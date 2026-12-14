from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings
from app.models import Attachment, ConversationParticipant, Crew, CrewMember, CrewReelItem, Message, User
from app.schemas.conversation import AttachmentSummary
from app.services.images import ImageValidationError, process_avatar
from app.services.storage import LocalStorage, R2Storage

ALLOWED_FILE_TYPES = {
    "application/pdf",
    "text/plain",
    "text/csv",
    "application/zip",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
BLOCKED_EXTENSIONS = {
    ".exe", ".bat", ".cmd", ".com", ".msi", ".sh", ".bash", ".ps1", ".php",
    ".js", ".mjs", ".html", ".htm", ".svg", ".py", ".rb", ".pl", ".jar",
}
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
VIDEO_TYPES = {"video/mp4", "video/webm", "video/quicktime"}


def _safe_name(filename: str | None) -> str | None:
    if not filename:
        return None
    name = Path(filename).name
    cleaned = "".join(char for char in name if char.isprintable()).strip()
    return cleaned[:255] or None


def _process_file(upload: UploadFile, settings: Settings) -> tuple[bytes, str, str, int | None, int | None]:
    original = _safe_name(upload.filename)
    suffix = Path(original or "").suffix.lower()
    content_type = (upload.content_type or "application/octet-stream").lower()
    if suffix in BLOCKED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="That file type is not allowed",
        )

    if content_type in IMAGE_TYPES or content_type.startswith("image/"):
        raw = upload.file.read(settings.max_image_attachment_bytes + 1)
        if len(raw) > settings.max_image_attachment_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Image is too large",
            )
        try:
            processed = process_avatar(
                raw,
                max_bytes=settings.max_image_attachment_bytes,
                max_dimension=2048,
            )
        except ImageValidationError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
        return processed.data, "image/webp", "image", processed.width, processed.height

    if content_type not in ALLOWED_FILE_TYPES and content_type not in VIDEO_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="That file type is not allowed",
        )
    raw = upload.file.read(settings.max_attachment_bytes + 1)
    if len(raw) > settings.max_attachment_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File is too large",
        )
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The file is empty")
    return raw, content_type, "file", None, None


def save_attachment(
    db: Session,
    user: User,
    upload: UploadFile,
    settings: Settings,
    storage: LocalStorage | R2Storage,
) -> Attachment:
    data, content_type, kind, width, height = _process_file(upload, settings)
    suffix = ".webp" if kind == "image" else (Path(_safe_name(upload.filename) or "").suffix.lower()[:16] or ".bin")
    key = f"attachments/{uuid.uuid4().hex}{suffix}"
    storage.put(key, data, content_type)
    attachment = Attachment(
        uploader_id=user.id,
        storage_key=key,
        original_filename=_safe_name(upload.filename),
        content_type=content_type,
        size_bytes=len(data),
        kind=kind,
        width=width,
        height=height,
    )
    db.add(attachment)
    try:
        db.commit()
    except Exception:
        db.rollback()
        storage.delete(key)
        raise
    db.refresh(attachment)
    return attachment


def attachment_summary(attachment: Attachment) -> AttachmentSummary:
    return AttachmentSummary(
        id=attachment.id,
        kind=attachment.kind,
        url=f"/api/attachments/{attachment.id}",
        filename=attachment.original_filename,
        content_type=attachment.content_type,
        size_bytes=attachment.size_bytes,
        width=attachment.width,
        height=attachment.height,
    )


def pending_attachments(
    db: Session, user: User, attachment_ids: list[uuid.UUID]
) -> list[Attachment]:
    if not attachment_ids:
        return []
    rows = db.scalars(
        select(Attachment).where(
            Attachment.id.in_(attachment_ids),
            Attachment.uploader_id == user.id,
            Attachment.message_id.is_(None),
        )
    ).all()
    if len(rows) != len(set(attachment_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more attachments are invalid or already used",
        )
    return list(rows)


def delete_pending_attachment(
    db: Session, user: User, attachment_id: uuid.UUID, storage: LocalStorage | R2Storage
) -> None:
    attachment = db.get(Attachment, attachment_id)
    crew_picture = db.scalar(
        select(Crew.id).where(Crew.avatar_attachment_id == attachment_id)
    )
    if (
        attachment is None
        or attachment.uploader_id != user.id
        or attachment.message_id is not None
        or crew_picture is not None
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")
    key = attachment.storage_key
    db.delete(attachment)
    db.commit()
    storage.delete(key)


def get_attachment_for_user(db: Session, user: User, attachment_id: uuid.UUID) -> Attachment:
    attachment = db.get(Attachment, attachment_id)
    if attachment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")
    if attachment.message_id is None:
        if attachment.uploader_id == user.id:
            return attachment
        from app.models import Status
        from app.services.statuses import can_view_status

        status_item = db.scalar(
            select(Status).where(Status.attachment_id == attachment.id)
        )
        if status_item is not None and can_view_status(db, user.id, status_item):
            return attachment
        reel_item = db.scalar(
            select(CrewReelItem).where(CrewReelItem.attachment_id == attachment.id)
        )
        if reel_item is not None:
            membership = db.scalar(
                select(CrewMember).where(
                    CrewMember.crew_id == reel_item.crew_id,
                    CrewMember.user_id == user.id,
                )
            )
            if membership is not None:
                return attachment
        crew = db.scalar(
            select(Crew).where(Crew.avatar_attachment_id == attachment.id)
        )
        if crew is not None:
            membership = db.scalar(
                select(CrewMember).where(
                    CrewMember.crew_id == crew.id,
                    CrewMember.user_id == user.id,
                )
            )
            if membership is not None:
                return attachment
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")
    message = db.scalar(
        select(Message)
        .options(joinedload(Message.conversation))
        .where(Message.id == attachment.message_id)
    )
    if message is None or message.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")
    membership = db.scalar(
        select(ConversationParticipant).where(
            ConversationParticipant.conversation_id == message.conversation_id,
            ConversationParticipant.user_id == user.id,
        )
    )
    if membership is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")
    if membership.cleared_at is not None:
        from datetime import UTC

        created = message.created_at
        cleared = membership.cleared_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=UTC)
        if cleared.tzinfo is None:
            cleared = cleared.replace(tzinfo=UTC)
        if created <= cleared:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")
    return attachment
