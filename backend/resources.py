import json
import os
import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy.orm import Session as DBSession

import models
import schemas
from auth import get_current_user, require_roles
from database import get_db
from session_access import get_session_for_member

router = APIRouter(tags=["resources"])

UPLOAD_DIR = Path(__file__).parent / "uploads" / "resources"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_RESOURCE_SIZE = 10 * 1024 * 1024  # 10 MB
ALLOWED_EXTENSIONS = {"pdf", "png", "jpg", "pptx", "docx", "zip"}
MEDIA_TYPES = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpg": "image/jpeg",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "zip": "application/zip",
}


def _signature_ok(ext: str, data: bytes) -> bool:
    if ext == "pdf":
        return data.startswith(b"%PDF")
    if ext == "png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == "jpg":
        return data.startswith(b"\xff\xd8\xff")
    return data.startswith(b"PK\x03\x04")  # pptx, docx and zip are all zip containers


def _original_name(raw: str | None) -> str:
    # Display only: strip any directory part and control characters. Never used as a path.
    name = (raw or "").replace("\\", "/").split("/")[-1]
    name = "".join(c for c in name if ord(c) >= 32)
    return name[:200]


def _out(r: models.SessionResource) -> schemas.ResourceOut:
    return schemas.ResourceOut.model_validate(r)


@router.post("/sessions/{session_id}/resources", response_model=schemas.ResourceOut, status_code=201)
async def create_resource(
    session_id: int,
    request: Request,
    db: DBSession = Depends(get_db),
    user: models.User = Depends(require_roles("admin", "super_admin")),
):
    if db.get(models.EventSession, session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")

    content_type = request.headers.get("content-type", "").lower()
    if content_type.startswith("application/json"):
        try:
            data = schemas.ResourceLinkCreate.model_validate(await request.json())
        except ValidationError as exc:
            raise HTTPException(
                status_code=422,
                detail=[{"loc": ["body", *map(str, e["loc"])], "msg": e["msg"], "type": e["type"]} for e in exc.errors()],
            )
        except json.JSONDecodeError:
            raise HTTPException(status_code=422, detail="Body is not valid JSON.")
        resource = models.SessionResource(
            session_id=session_id, title=data.title, kind="link", url=data.url, created_by=user.id
        )
    elif content_type.startswith("multipart/form-data"):
        form = await request.form()
        upload = form.get("file")
        title = form.get("title")
        if not isinstance(title, str) or not (3 <= len(title.strip()) <= 120):
            raise HTTPException(status_code=422, detail="Title must be 3 to 120 characters.")
        if not hasattr(upload, "read"):
            raise HTTPException(status_code=422, detail="A file is required.")
        original = _original_name(upload.filename)
        ext = original.rsplit(".", 1)[-1].lower() if "." in original else ""
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(status_code=400, detail="Allowed file types: pdf, png, jpg, pptx, docx, zip.")
        contents = await upload.read(MAX_RESOURCE_SIZE + 1)
        if len(contents) > MAX_RESOURCE_SIZE:
            raise HTTPException(status_code=400, detail="File is too large. Maximum size is 10 MB.")
        if not _signature_ok(ext, contents):
            raise HTTPException(status_code=400, detail=f"File content does not look like a real .{ext} file.")
        stored = f"{secrets.token_hex(16)}.{ext}"
        with open(UPLOAD_DIR / stored, "wb") as f:
            f.write(contents)
        resource = models.SessionResource(
            session_id=session_id,
            title=title.strip(),
            kind="file",
            file_path=stored,
            original_filename=original,
            created_by=user.id,
        )
    else:
        raise HTTPException(status_code=415, detail="Send JSON for a link or multipart/form-data for a file.")

    try:
        db.add(resource)
        db.commit()
    except Exception:
        db.rollback()
        if resource.file_path:
            (UPLOAD_DIR / resource.file_path).unlink(missing_ok=True)
        raise
    db.refresh(resource)
    return _out(resource)


@router.get("/sessions/{session_id}/resources", response_model=list[schemas.ResourceOut])
def list_resources(
    session_id: int,
    db: DBSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    get_session_for_member(db, session_id, user)
    rows = (
        db.query(models.SessionResource)
        .filter(models.SessionResource.session_id == session_id)
        .order_by(models.SessionResource.created_at.desc(), models.SessionResource.id.desc())
        .all()
    )
    return [_out(r) for r in rows]


@router.get("/resources/{resource_id}/file")
def download_resource(
    resource_id: int,
    db: DBSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    resource = db.get(models.SessionResource, resource_id)
    if resource is None:
        raise HTTPException(status_code=404, detail="Resource not found")
    get_session_for_member(db, resource.session_id, user)  # 404 for non-members
    if resource.kind != "file" or not resource.file_path:
        raise HTTPException(status_code=404, detail="Resource not found")
    path = UPLOAD_DIR / resource.file_path
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Resource file is missing on the server.")
    ext = resource.file_path.rsplit(".", 1)[-1]
    return FileResponse(
        path,
        media_type=MEDIA_TYPES.get(ext, "application/octet-stream"),
        filename=resource.original_filename or resource.file_path,
        content_disposition_type="attachment",
    )


@router.delete("/resources/{resource_id}")
def delete_resource(
    resource_id: int,
    db: DBSession = Depends(get_db),
    user: models.User = Depends(require_roles("admin", "super_admin")),
):
    resource = db.get(models.SessionResource, resource_id)
    if resource is None:
        raise HTTPException(status_code=404, detail="Resource not found")
    stored = resource.file_path
    db.delete(resource)
    db.commit()
    if stored:
        try:
            os.remove(UPLOAD_DIR / stored)
        except OSError:
            pass
    return {"message": "Resource deleted"}
