from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_same_origin
from app.db.session import get_db
from app.models import User
from app.schemas.status import StatusCreateRequest, StatusGroupResponse, StatusResponse, StatusViewerResponse, StatusSettings
from app.services import statuses as service

router = APIRouter(
    prefix="/api/statuses",
    tags=["statuses"],
    dependencies=[Depends(require_same_origin)],
)


@router.get("", response_model=list[StatusGroupResponse])
def get_feed(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.feed(db, user.id)


@router.get("/mine", response_model=list[StatusResponse])
def get_mine(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.my_statuses(db, user.id)


@router.get("/settings", response_model=StatusSettings)
def get_status_settings(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.status_settings(db, user)


@router.put("/settings", response_model=StatusSettings)
def update_status_settings(payload: StatusSettings, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.update_status_settings(db, user, payload)


@router.post("", response_model=StatusResponse, status_code=status.HTTP_201_CREATED)
def create_status(
    payload: StatusCreateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.create_status(db, user, payload)


@router.post("/{status_id}/view", response_model=StatusResponse)
def view_status(
    status_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.mark_viewed(db, user.id, status_id)


@router.get("/{status_id}/viewers", response_model=list[StatusViewerResponse])
def get_status_viewers(status_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.status_viewers(db, user.id, status_id)


@router.delete("/{status_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_status(
    status_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    service.delete_status(db, user.id, status_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
