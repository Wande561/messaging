from __future__ import annotations

import base64
import json
import logging
from functools import lru_cache

from py_vapid import Vapid
from pywebpush import WebPushException, webpush
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings, get_settings
from app.db.session import SessionLocal
from app.models import ConversationParticipant, Message, PushSubscription
from app.realtime import manager

logger = logging.getLogger(__name__)


def _b64decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


@lru_cache
def _vapid() -> Vapid | None:
    settings = get_settings()
    if not settings.vapid_private_key or not settings.vapid_public_key:
        return None
    return Vapid.from_raw(_b64decode(settings.vapid_private_key))


def subscribe(db: Session, user_id, endpoint: str, p256dh: str, auth: str) -> None:
    existing = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if existing is not None:
        existing.user_id = user_id
        existing.p256dh = p256dh
        existing.auth = auth
    else:
        db.add(
            PushSubscription(user_id=user_id, endpoint=endpoint, p256dh=p256dh, auth=auth)
        )
    db.commit()


def unsubscribe(db: Session, user_id, endpoint: str) -> None:
    existing = db.scalar(
        select(PushSubscription).where(
            PushSubscription.endpoint == endpoint,
            PushSubscription.user_id == user_id,
        )
    )
    if existing is not None:
        db.delete(existing)
        db.commit()


def _notification_body(message: Message, sender_name: str) -> str:
    text = message.content.strip()
    if text:
        return f"{sender_name}: {text[:160]}"
    if message.attachments:
        kind = message.attachments[0].kind
        return f"{sender_name} sent {'a photo' if kind == 'image' else 'a file'}"
    return f"New message from {sender_name}"


def send_message_pushes(message_id) -> None:
    settings = get_settings()
    vapid = _vapid()
    if vapid is None:
        return
    with SessionLocal() as db:
        message = db.scalar(
            select(Message).options(joinedload(Message.sender)).where(Message.id == message_id)
        )
        if message is None or message.deleted_at is not None:
            return
        participants = db.execute(
            select(ConversationParticipant.user_id, ConversationParticipant.is_muted)
            .where(ConversationParticipant.conversation_id == message.conversation_id)
        ).all()
        recipients = [
            user_id
            for user_id, muted in participants
            if user_id != message.sender_id and not muted and not manager.is_online(user_id)
        ]
        if not recipients:
            return
        subscriptions = db.scalars(
            select(PushSubscription).where(PushSubscription.user_id.in_(recipients))
        ).all()
        if not subscriptions:
            return

        payload = json.dumps(
            {
                "title": "New message",
                "body": _notification_body(message, message.sender.display_name),
                "url": f"/chat?c={message.conversation_id}",
                "tag": f"conversation-{message.conversation_id}",
            }
        )
        remove_ids = []
        for subscription in subscriptions:
            try:
                webpush(
                    subscription_info={
                        "endpoint": subscription.endpoint,
                        "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
                    },
                    data=payload,
                    vapid_private_key=vapid,
                    vapid_claims={"sub": settings.vapid_subject},
                    timeout=10,
                )
            except WebPushException as exc:
                status_code = getattr(getattr(exc, "response", None), "status_code", None)
                if status_code in (404, 410):
                    remove_ids.append(subscription.id)
                else:
                    logger.warning("push delivery failed: %s", exc)
            except Exception:
                logger.exception("push delivery failed")
        if remove_ids:
            db.query(PushSubscription).filter(PushSubscription.id.in_(remove_ids)).delete(
                synchronize_session=False
            )
            db.commit()
