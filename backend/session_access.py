from fastapi import HTTPException
from sqlalchemy.orm import Session as DBSession

from events import can_view_event
from models import EventSession, Registration, User

NOT_FOUND = "Session not found"


def is_admin(user: User) -> bool:
    return user.role.name in ("admin", "super_admin")


def get_session_for_member(db: DBSession, session_id: int, user: User) -> EventSession:
    """The session if `user` is a session member (admin, super_admin, or a student with a CONFIRMED
    registration on it and a visible event). Otherwise 404, never 403, so existence is not leaked."""
    session_obj = db.get(EventSession, session_id)
    if session_obj is None:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    if is_admin(user):
        return session_obj
    confirmed = (
        db.query(Registration.id)
        .filter(
            Registration.session_id == session_id,
            Registration.user_id == user.id,
            Registration.status == "CONFIRMED",
        )
        .first()
    )
    if confirmed is None or not can_view_event(db, session_obj.event, user):
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return session_obj
