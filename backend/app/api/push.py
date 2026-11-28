from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_same_origin
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models import User
from app.schemas.push import PushSubscriptionRequest, PushUnsubscribeRequest
from app.services.push import subscribe, unsubscribe

router = APIRouter(
    prefix="/api/push",
    tags=["push"],
    dependencies=[Depends(require_same_origin)],
)


@router.get("/public-key")
def get_public_key(settings: Settings = Depends(get_settings)) -> dict[str, str]:
    if not settings.vapid_public_key:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Push is not configured")
    return {"public_key": settings.vapid_public_key}


@router.post("/subscribe", status_code=status.HTTP_204_NO_CONTENT)
def subscribe_push(
    payload: PushSubscriptionRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    p256dh = payload.keys.get("p256dh")
    auth = payload.keys.get("auth")
    if not p256dh or not auth:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid subscription keys")
    subscribe(db, user.id, payload.endpoint, p256dh, auth)


@router.delete("/subscribe", status_code=status.HTTP_204_NO_CONTENT)
def unsubscribe_push(
    payload: PushUnsubscribeRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    unsubscribe(db, user.id, payload.endpoint)
