import os
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, delete, func, select
from sqlalchemy.orm import Session, joinedload

from auth import get_current_user_optional, require_roles
from database import get_db
from seats import seats_taken
from models import (
    Assignment,
    AssignmentSubmission,
    Certificate,
    Event,
    EventCategory,
    EventSession,
    Registration,
    SessionPost,
    SessionResource,
    SessionType,
    User,
)
from schemas import (
    EventCreate,
    EventMode,
    EventOut,
    EventUpdate,
    SessionCreate,
    SessionOut,
    SessionUpdate,
    StandaloneEventCreate,
    check_payment_details,
)

PAYMENT_FIELDS = {"payment_method", "account_title", "account_number", "payment_instructions"}

router = APIRouter(prefix="/events", tags=["events"])
sessions_router = APIRouter(prefix="/sessions", tags=["events"])


def _is_admin(user: User | None) -> bool:
    return user is not None and user.role.name in ("admin", "super_admin")


def _event_out(event: Event, user: User | None) -> EventOut:
    """EventOut plus the creator's full name, shown to admin/super_admin viewers only."""
    out = EventOut.model_validate(event)
    out.category = event.category_ref.name if event.category_ref else None
    if _is_admin(user):
        out.created_by_name = event.creator.full_name if event.creator else "Unknown"
    return out


def _resolve_category(db: Session, name: str | None, category_id: int | None) -> EventCategory | None:
    """The category a request refers to (category_id wins over name); None when empty. 400 if it does not exist."""
    if category_id is not None:
        found = db.get(EventCategory, category_id)
    elif name is not None and name.strip():
        found = db.scalars(select(EventCategory).where(func.lower(EventCategory.name) == name.strip().lower())).first()
    else:
        return None
    if found is None:
        raise HTTPException(status_code=400, detail="Unknown category. Pick one from GET /lookups/categories.")
    return found


def _check_session_type(db: Session, session_type_id: int | None) -> None:
    if session_type_id is not None and db.get(SessionType, session_type_id) is None:
        raise HTTPException(status_code=400, detail="Unknown session type. Pick one from GET /lookups/session-types.")


def can_view_event(db: Session, event: Event, user: User | None) -> bool:
    if event.status == "PUBLISHED" or _is_admin(user):
        return True
    if user is None or event.status == "DRAFT":
        return False
    return (
        db.query(Registration.id)
        .join(EventSession, Registration.session_id == EventSession.id)
        .filter(EventSession.event_id == event.id, Registration.user_id == user.id)
        .first()
        is not None
    )


def _links_payload(links, legacy):
    """Returns (links_json, primary_url). meeting_links wins over the legacy single field."""
    if links is not None:
        dumped = [l.model_dump() for l in links]
        return (dumped or None), (dumped[0]["url"] if dumped else None)
    if legacy:
        return [{"platform": "other", "label": None, "url": legacy, "public": False}], legacy
    return None, None


def _build_event(db: Session, data: EventCreate, user: User, mode: str) -> Event:
    category = _resolve_category(db, data.category, data.category_id)
    return Event(
        title=data.title,
        description=data.description,
        category=category.name if category else None,
        category_id=category.id if category else None,
        organizer=data.organizer,
        capacity=data.capacity,
        registration_deadline=data.registration_deadline,
        fee_amount=data.fee_amount,
        location_type=data.location_type,
        created_by=user.id,
        status="DRAFT",
        mode=mode,
    )


def _build_session(db: Session, data: SessionCreate) -> EventSession:
    """Validates a session payload and returns an unattached EventSession (the caller sets the event)."""
    if data.ends_at <= data.starts_at:
        raise HTTPException(status_code=400, detail="Session end time must be after the start time.")
    links, primary = _links_payload(data.meeting_links, data.meeting_link)
    payment = _payment_fields(data.fee_amount, data.payment_method, data.account_title, data.account_number, data.payment_instructions)
    _check_session_type(db, data.session_type_id)
    return EventSession(
        session_type_id=data.session_type_id,
        title=data.title,
        starts_at=data.starts_at,
        ends_at=data.ends_at,
        timezone=data.timezone,
        location=data.location,
        capacity=data.capacity,
        meeting_link=primary,
        meeting_links=links,
        speaker=data.speaker,
        fee_amount=data.fee_amount,
        **payment,
    )


@router.post("", response_model=EventOut, status_code=status.HTTP_201_CREATED)
def create_event(
    data: EventCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "super_admin")),
):
    event = _build_event(db, data, user, "multi_session")
    db.add(event)
    db.commit()
    db.refresh(event)
    return _event_out(event, user)


@router.post("/standalone", response_model=EventOut, status_code=status.HTTP_201_CREATED)
def create_standalone_event(
    data: StandaloneEventCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "super_admin")),
):
    """Creates an event and its single session in one transaction. Everything is validated before anything is written."""
    event = _build_event(db, data.event, user, "standalone")
    event.sessions.append(_build_session(db, data.session))
    try:
        db.add(event)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(event)
    return _event_out(event, user)


@router.get("", response_model=list[EventOut])
def list_events(
    category: str | None = None,
    category_id: int | None = None,
    location_type: str | None = None,
    mode: EventMode | None = None,
    is_free: bool | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    pkt = timezone(timedelta(hours=5))
    query = db.query(Event).options(joinedload(Event.creator), joinedload(Event.category_ref))
    if not _is_admin(user):
        query = query.filter(Event.status == "PUBLISHED")
    if category_id is not None:
        query = query.filter(Event.category_id == category_id)
    if category and category.strip():
        query = query.filter(Event.category_ref.has(func.lower(EventCategory.name) == category.strip().lower()))
    if mode:
        query = query.filter(Event.mode == mode)
    if location_type:
        query = query.filter(Event.location_type == location_type)
    if is_free is True:
        query = query.filter(~Event.sessions.any(EventSession.fee_amount > 0))
    elif is_free is False:
        query = query.filter(Event.sessions.any(EventSession.fee_amount > 0))
    if date_from or date_to:
        conditions = []
        if date_from:
            conditions.append(EventSession.ends_at >= datetime.combine(date_from, time.min, tzinfo=pkt))
        if date_to:
            conditions.append(
                EventSession.starts_at
                < datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=pkt)
            )
        query = query.filter(Event.sessions.any(and_(*conditions)))
    return [_event_out(e, user) for e in query.order_by(Event.created_at.desc()).all()]


@router.get("/{event_id}", response_model=EventOut)
def get_event(
    event_id: int,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    event = db.get(Event, event_id, options=[joinedload(Event.creator), joinedload(Event.category_ref)])
    if event is None or not can_view_event(db, event, user):
        raise HTTPException(status_code=404, detail="Event not found.")
    return _event_out(event, user)


@router.post("/{event_id}/publish", response_model=EventOut)
def publish_event(
    event_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("super_admin")),
):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found.")
    if event.status != "DRAFT":
        raise HTTPException(status_code=400, detail=f"Event is already '{event.status}', not a draft.")
    event.status = "PUBLISHED"
    db.commit()
    db.refresh(event)
    return _event_out(event, user)


def _payment_fields(
    fee_amount: Decimal,
    method: str | None,
    title: str | None,
    number: str | None,
    instructions: str | None,
) -> dict:
    """Payment account fields for a session. Free sessions (session fee 0) store none."""
    try:
        check_payment_details(fee_amount, title, number)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not fee_amount:
        return {"payment_method": None, "account_title": None, "account_number": None, "payment_instructions": None}
    return {
        "payment_method": method,
        "account_title": title,
        "account_number": number,
        "payment_instructions": instructions,
    }


@router.post("/{event_id}/sessions", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
def create_session(
    event_id: int,
    data: SessionCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "super_admin")),
):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found.")
    if event.mode == "standalone":
        raise HTTPException(status_code=409, detail="Standalone events have exactly one session")
    new_session = _build_session(db, data)
    new_session.event_id = event_id
    db.add(new_session)
    db.commit()
    db.refresh(new_session)
    return new_session


@router.get("/{event_id}/sessions", response_model=list[SessionOut])
def list_sessions(
    event_id: int,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
):
    event = db.get(Event, event_id)
    if event is None or not can_view_event(db, event, user):
        raise HTTPException(status_code=404, detail="Event not found.")
    sessions = (
        db.query(EventSession)
        .filter(EventSession.event_id == event_id)
        .order_by(EventSession.starts_at)
        .all()
    )
    admin = _is_admin(user)
    confirmed_ids = set()
    if user is not None and not admin and sessions:
        confirmed_ids = {
            sid
            for (sid,) in db.query(Registration.session_id).filter(
                Registration.user_id == user.id,
                Registration.status == "CONFIRMED",
                Registration.session_id.in_([s.id for s in sessions]),
            )
        }
    result = []
    for s in sessions:
        out = SessionOut.model_validate(s)
        if not admin and s.id not in confirmed_ids:
            out.meeting_link = None
            out.meeting_links = [link for link in out.meeting_links if link.public]
        if user is None:
            for field in PAYMENT_FIELDS:
                setattr(out, field, None)
        result.append(out)
    return result


@router.patch("/{event_id}", response_model=EventOut)
def update_event(
    event_id: int,
    data: EventUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "super_admin")),
):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found.")
    changes = data.model_dump(exclude_unset=True)
    if changes.keys() & {"category", "category_id"}:
        category = _resolve_category(db, changes.get("category"), changes.get("category_id"))
        event.category_id = category.id if category else None
        event.category = category.name if category else None
    changes.pop("category", None)
    changes.pop("category_id", None)
    for field, value in changes.items():
        if field in ("title", "fee_amount", "organizer") and value is None:
            raise HTTPException(status_code=400, detail=f"{field} cannot be empty.")
        setattr(event, field, value)
    db.commit()
    db.refresh(event)
    return _event_out(event, user)


@router.patch("/{event_id}/sessions/{session_id}", response_model=SessionOut)
def update_session(
    event_id: int,
    session_id: int,
    data: SessionUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "super_admin")),
):
    event_session = db.get(EventSession, session_id)
    if event_session is None or event_session.event_id != event_id:
        raise HTTPException(status_code=404, detail="Session not found.")
    changes = data.model_dump(exclude_unset=True)
    for field in ("title", "starts_at", "ends_at", "timezone", "fee_amount"):
        if field in changes and changes[field] is None:
            raise HTTPException(status_code=400, detail=f"{field} cannot be empty.")
    _check_session_type(db, changes.get("session_type_id"))
    for field, value in changes.items():
        setattr(event_session, field, value)
    if "meeting_links" in changes:
        links = changes["meeting_links"] or []
        event_session.meeting_links = links or None
        event_session.meeting_link = links[0]["url"] if links else None
    elif "meeting_link" in changes:
        legacy = changes["meeting_link"]
        event_session.meeting_links = (
            [{"platform": "other", "label": None, "url": legacy, "public": False}] if legacy else None
        )
    if changes.keys() & (PAYMENT_FIELDS | {"fee_amount"}):
        try:
            payment = _payment_fields(
                event_session.fee_amount,
                event_session.payment_method,
                event_session.account_title,
                event_session.account_number,
                event_session.payment_instructions,
            )
        except HTTPException:
            db.rollback()
            raise
        for field, value in payment.items():
            setattr(event_session, field, value)
    if event_session.ends_at <= event_session.starts_at:
        db.rollback()
        raise HTTPException(status_code=400, detail="Session end time must be after the start time.")
    if event_session.capacity and event_session.capacity < seats_taken(event_session):
        db.rollback()
        raise HTTPException(status_code=400, detail="Capacity cannot be lower than the current registrations.")
    db.commit()
    db.refresh(event_session)
    return event_session

HAS_REGISTRATIONS = "This cannot be deleted because it has registrations. Cancel or finish it instead."


def _delete_sessions(db: Session, session_ids: list[int]) -> list[str]:
    """Deletes the assignments (and submissions) of these sessions, then the sessions. Returns file paths to remove after commit."""
    if not session_ids:
        return []
    assignment_ids = select(Assignment.id).where(Assignment.session_id.in_(session_ids))
    files = list(
        db.scalars(select(AssignmentSubmission.file_path).where(AssignmentSubmission.assignment_id.in_(assignment_ids)))
    )
    resource_dir = os.path.join(os.path.dirname(__file__), "uploads", "resources")
    files += [
        os.path.join(resource_dir, name)
        for name in db.scalars(
            select(SessionResource.file_path).where(
                SessionResource.session_id.in_(session_ids), SessionResource.file_path.is_not(None)
            )
        )
    ]
    db.execute(delete(SessionResource).where(SessionResource.session_id.in_(session_ids)))
    db.execute(delete(SessionPost).where(SessionPost.session_id.in_(session_ids)))
    db.execute(delete(AssignmentSubmission).where(AssignmentSubmission.assignment_id.in_(assignment_ids)))
    db.execute(delete(Assignment).where(Assignment.session_id.in_(session_ids)))
    db.execute(delete(EventSession).where(EventSession.id.in_(session_ids)))
    return files


def _remove_files(paths: list[str]) -> None:
    for path in paths:
        try:
            os.remove(path)
        except OSError:
            pass


@router.delete("/{event_id}")
def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("super_admin")),
):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found.")
    registrations = db.scalar(
        select(func.count(Registration.id))
        .join(EventSession, Registration.session_id == EventSession.id)
        .where(EventSession.event_id == event_id)
    )
    if registrations:
        raise HTTPException(status_code=409, detail=HAS_REGISTRATIONS)
    if db.scalar(select(func.count(Certificate.id)).where(Certificate.event_id == event_id)):
        raise HTTPException(
            status_code=409,
            detail="This cannot be deleted because certificates were issued for it. Finish it instead.",
        )
    try:
        session_ids = list(db.scalars(select(EventSession.id).where(EventSession.event_id == event_id)))
        files = _delete_sessions(db, session_ids)
        db.execute(delete(Event).where(Event.id == event_id))
        db.commit()
    except Exception:
        db.rollback()
        raise
    _remove_files(files)
    return {"message": "Event deleted"}


@sessions_router.delete("/{session_id}")
def delete_session(
    session_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("super_admin")),
):
    event_session = db.get(EventSession, session_id)
    if event_session is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    if event_session.event.mode == "standalone":
        raise HTTPException(status_code=409, detail="Standalone events have exactly one session. Delete the event instead.")
    if db.scalar(select(func.count(Registration.id)).where(Registration.session_id == session_id)):
        raise HTTPException(status_code=409, detail=HAS_REGISTRATIONS)
    try:
        files = _delete_sessions(db, [session_id])
        db.commit()
    except Exception:
        db.rollback()
        raise
    _remove_files(files)
    return {"message": "Session deleted"}


@router.patch("/{event_id}/finish", response_model=EventOut)
def finish_event(
    event_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("super_admin")),
):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found.")
    if event.status != "PUBLISHED":
        raise HTTPException(status_code=400, detail=f"Only a published event can be finished, not '{event.status}'.")
    event.status = "FINISHED"
    db.commit()
    db.refresh(event)
    return _event_out(event, user)


@router.patch("/{event_id}/reopen", response_model=EventOut)
def reopen_event(
    event_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("super_admin")),
):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found.")
    if event.status != "FINISHED":
        raise HTTPException(status_code=400, detail="Only finished events can be reopened.")
    event.status = "PUBLISHED"
    db.commit()
    db.refresh(event)
    return _event_out(event, user)
