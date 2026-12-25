from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session as DBSession, joinedload

import models
import schemas
from auth import get_current_user, require_roles
from database import get_db
from rate_limit import enforce
from session_access import get_session_for_member, is_admin

router = APIRouter(tags=["posts"])

POSTS_PER_MINUTE = 10


def _out(post: models.SessionPost) -> schemas.PostOut:
    return schemas.PostOut(
        id=post.id,
        session_id=post.session_id,
        user_id=post.user_id,
        kind=post.kind,
        body=post.body,
        author_full_name=post.user.full_name,
        author_role=post.user.role.name,
        created_at=post.created_at,
        edited_at=post.edited_at,
    )


def _create(db: DBSession, session_id: int, user: models.User, kind: str, payload: schemas.PostCreate):
    enforce(f"post:{user.id}", POSTS_PER_MINUTE, 60)
    post = models.SessionPost(session_id=session_id, user_id=user.id, kind=kind, body=payload.body)
    db.add(post)
    db.commit()
    db.refresh(post)
    return _out(post)


@router.post("/sessions/{session_id}/announcements", response_model=schemas.PostOut, status_code=201)
def create_announcement(
    session_id: int,
    payload: schemas.PostCreate,
    db: DBSession = Depends(get_db),
    user: models.User = Depends(require_roles("admin", "super_admin")),
):
    get_session_for_member(db, session_id, user)
    return _create(db, session_id, user, "announcement", payload)


@router.post("/sessions/{session_id}/comments", response_model=schemas.PostOut, status_code=201)
def create_comment(
    session_id: int,
    payload: schemas.PostCreate,
    db: DBSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    get_session_for_member(db, session_id, user)
    return _create(db, session_id, user, "comment", payload)


@router.get("/sessions/{session_id}/posts", response_model=list[schemas.PostOut])
def list_posts(
    session_id: int,
    kind: str | None = Query(None, pattern="^(announcement|comment)$"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: DBSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    get_session_for_member(db, session_id, user)
    query = (
        db.query(models.SessionPost)
        .options(joinedload(models.SessionPost.user).joinedload(models.User.role))
        .filter(models.SessionPost.session_id == session_id)
    )
    if kind:
        query = query.filter(models.SessionPost.kind == kind)
    rows = query.order_by(models.SessionPost.created_at.desc(), models.SessionPost.id.desc()).offset(offset).limit(limit).all()
    return [_out(p) for p in rows]


@router.delete("/posts/{post_id}")
def delete_post(
    post_id: int,
    db: DBSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    post = db.get(models.SessionPost, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    if post.user_id != user.id and not is_admin(user):
        raise HTTPException(status_code=404, detail="Post not found")
    db.delete(post)
    db.commit()
    return {"message": "Post deleted"}
