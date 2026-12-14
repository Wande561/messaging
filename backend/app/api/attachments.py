from uuid import UUID

from fastapi import APIRouter, Depends, File, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_same_origin
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models import User
from app.schemas.conversation import AttachmentSummary
from app.services.attachments import (
    attachment_summary,
    delete_pending_attachment,
    get_attachment_for_user,
    save_attachment,
)
from app.services.storage import get_storage

router = APIRouter(
    prefix="/api/attachments",
    tags=["attachments"],
    dependencies=[Depends(require_same_origin)],
)


def storage_dependency(settings: Settings = Depends(get_settings)):
    return get_storage(settings)


@router.post("", response_model=AttachmentSummary, status_code=status.HTTP_201_CREATED)
def upload_attachment(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    storage=Depends(storage_dependency),
) -> AttachmentSummary:
    attachment = save_attachment(db, user, file, settings, storage)
    return attachment_summary(attachment)


@router.delete("/{attachment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_attachment(
    attachment_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    storage=Depends(storage_dependency),
) -> Response:
    delete_pending_attachment(db, user, attachment_id, storage)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{attachment_id}", response_model=None)
def download_attachment(
    attachment_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    storage=Depends(storage_dependency),
):
    attachment = get_attachment_for_user(db, user, attachment_id)
    data = storage.get(attachment.storage_key)
    disposition = "inline" if attachment.kind == "image" or attachment.content_type.startswith("video/") else "attachment"
    filename = (attachment.original_filename or "attachment").replace('"', "")
    return Response(
        content=data,
        media_type=attachment.content_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
        },
    )
