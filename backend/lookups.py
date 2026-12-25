from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import require_roles
from database import get_db
from models import Event, EventCategory, EventSession, SessionType, User
from schemas import LookupIn, LookupOut

router = APIRouter(prefix="/lookups", tags=["lookups"])

admin_only = require_roles("admin", "super_admin")


def _find_by_name(db: Session, model, name: str, exclude_id: int | None = None):
    query = select(model).where(func.lower(model.name) == name.lower())
    if exclude_id is not None:
        query = query.where(model.id != exclude_id)
    return db.scalars(query).first()


def _duplicate() -> HTTPException:
    return HTTPException(status_code=409, detail="An option with this name already exists.")


def _register(path: str, model, label: str, label_title: str, usage_count, on_rename=None):
    """Adds GET / POST / PATCH / DELETE routes for one lookup table."""

    @router.get(path, response_model=list[LookupOut], name=f"list_{label}")
    def list_items(db: Session = Depends(get_db)):
        return db.scalars(select(model).order_by(func.lower(model.name))).all()

    @router.post(path, response_model=LookupOut, status_code=status.HTTP_201_CREATED, name=f"create_{label}")
    def create_item(data: LookupIn, db: Session = Depends(get_db), user: User = Depends(admin_only)):
        if _find_by_name(db, model, data.name):
            raise _duplicate()
        item = model(name=data.name, is_default=False, created_by=user.id)
        db.add(item)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise _duplicate()
        db.refresh(item)
        return item

    @router.patch(path + "/{item_id}", response_model=LookupOut, name=f"rename_{label}")
    def rename_item(item_id: int, data: LookupIn, db: Session = Depends(get_db), user: User = Depends(admin_only)):
        item = db.get(model, item_id)
        if item is None:
            raise HTTPException(status_code=404, detail="Not found.")
        if _find_by_name(db, model, data.name, exclude_id=item_id):
            raise _duplicate()
        item.name = data.name
        if on_rename:
            on_rename(db, item)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise _duplicate()
        db.refresh(item)
        return item

    @router.delete(path + "/{item_id}", name=f"delete_{label}")
    def delete_item(item_id: int, db: Session = Depends(get_db), user: User = Depends(admin_only)):
        item = db.get(model, item_id)
        if item is None:
            raise HTTPException(status_code=404, detail="Not found.")
        count, noun = usage_count(db, item_id)
        if count:
            raise HTTPException(status_code=409, detail=f"In use by {count} {noun}")
        db.delete(item)
        db.commit()
        return {"message": f"{label_title} deleted"}


def _sync_event_category_name(db: Session, category: EventCategory) -> None:
    # events.category mirrors the name until that column is dropped.
    db.execute(update(Event).where(Event.category_id == category.id).values(category=category.name))


_register(
    "/categories",
    EventCategory,
    "categories",
    "Category",
    lambda db, i: (db.scalar(select(func.count(Event.id)).where(Event.category_id == i)), "events"),
    on_rename=_sync_event_category_name,
)
_register(
    "/session-types",
    SessionType,
    "session_types",
    "Session type",
    lambda db, i: (db.scalar(select(func.count(EventSession.id)).where(EventSession.session_type_id == i)), "sessions"),
)
