from __future__ import annotations

import logging
import time
import uuid
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import joinedload
from starlette.concurrency import run_in_threadpool

from app.auth.tokens import digest_secret
from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models import AuthSession, User
from app.realtime import (
    HEARTBEAT_INTERVAL_SECONDS,
    clear_typing_for_user,
    make_event,
    manager,
    notify_delivery,
    notify_new_message,
    notify_presence,
    start_typing,
    stop_typing,
)
from app.schemas.conversation import SendMessageRequest
from app.services.conversations import (
    conversation_ids_for_user,
    conversation_participant_ids,
    is_conversation_member,
    mark_all_delivered_for_user,
    send_message,
)
from app.services.profile import blocked_between, touch_last_seen

logger = logging.getLogger(__name__)
router = APIRouter(tags=["realtime"])


def _authenticate(raw_token: str | None) -> tuple[UUID, str, datetime | None] | None:
    if not raw_token:
        return None
    with SessionLocal() as db:
        session = db.scalar(
            select(AuthSession)
            .options(joinedload(AuthSession.user))
            .where(
                AuthSession.token_hash == digest_secret(raw_token),
                AuthSession.revoked_at.is_(None),
            )
        )
        if session is None:
            return None
        expires_at = session.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=UTC)
        if expires_at <= datetime.now(UTC):
            return None
        return session.user.id, session.user.display_name, expires_at


def _is_member(conversation_id: UUID, user_id: UUID) -> bool:
    with SessionLocal() as db:
        return is_conversation_member(db, conversation_id, user_id)


def _conversation_ids(user_id: UUID) -> list[UUID]:
    with SessionLocal() as db:
        return conversation_ids_for_user(db, user_id)


def _mark_all_delivered(user_id: UUID) -> tuple[datetime, list[UUID]]:
    with SessionLocal() as db:
        return mark_all_delivered_for_user(db, user_id)


def _mark_last_seen(user_id: UUID) -> datetime:
    with SessionLocal() as db:
        return touch_last_seen(db, user_id)


def _typing_allowed(conversation_id: UUID, user_id: UUID) -> tuple[bool, str]:
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None or not user.show_online_status:
            return False, "hidden"
        participants = conversation_participant_ids(db, conversation_id)
        if user_id not in participants:
            return False, "forbidden"
        if any(
            other_id != user_id and blocked_between(db, user_id, other_id)
            for other_id in participants
        ):
            return False, "forbidden"
        return True, ""


def _persist_message(
    user_id: UUID,
    conversation_id: UUID,
    content: str,
    client_message_id: str,
    attachment_ids: list[UUID],
    reply_to_message_id: UUID | None,
):
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None:
            raise HTTPException(status_code=401, detail="Authentication required")
        return send_message(
            db,
            user,
            conversation_id,
            content,
            client_message_id,
            attachment_ids,
            reply_to_message_id,
        )


def _parse_uuid(value: Any) -> UUID | None:
    try:
        return UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None


async def _send_error(websocket: WebSocket, code: str, detail: str, **extra: Any) -> None:
    await websocket.send_json(
        make_event("connection.error", code=code, detail=detail, **extra)
    )


@router.websocket("/api/ws")
async def realtime_socket(websocket: WebSocket) -> None:
    settings = get_settings()
    origin = websocket.headers.get("origin")
    allowed = {value.rstrip("/") for value in settings.frontend_origins}
    if origin and origin.rstrip("/") not in allowed:
        await websocket.close(code=4403)
        return

    raw_token = websocket.cookies.get(settings.session_cookie_name)
    identity = await run_in_threadpool(_authenticate, raw_token)
    if identity is None:
        await websocket.close(code=4401)
        return

    user_id, display_name, expires_at = identity
    state, first_connection = await manager.connect(user_id, websocket, expires_at)

    conversation_ids = await run_in_threadpool(_conversation_ids, user_id)
    for conversation_id in conversation_ids:
        manager.join(websocket, conversation_id)

    await websocket.send_json(
        make_event(
            "connection.established",
            user_id=str(user_id),
            conversation_ids=[str(value) for value in conversation_ids],
            heartbeat_seconds=HEARTBEAT_INTERVAL_SECONDS,
        )
    )

    # A connected client counts as delivered for everything already stored.
    watermark, changed = await run_in_threadpool(_mark_all_delivered, user_id)
    for conversation_id in changed:
        await notify_delivery(conversation_id, user_id, watermark)
    if first_connection:
        await notify_presence(user_id, True)

    last_typing_sent = 0.0

    try:
        while True:
            if expires_at is not None and datetime.now(UTC) >= expires_at:
                await websocket.close(code=4401)
                break

            payload = await websocket.receive_json()
            manager.touch(websocket)

            if not isinstance(payload, dict):
                await _send_error(websocket, "invalid_event", "Event must be a JSON object")
                continue

            event_type = payload.get("type")

            if event_type == "ping":
                await websocket.send_json(
                    make_event("pong", client_timestamp=payload.get("timestamp"))
                )
                continue

            if event_type == "pong":
                continue

            if event_type in ("typing.started", "typing"):
                now = time.monotonic()
                if now - last_typing_sent < 1.0:
                    continue
                last_typing_sent = now
                conversation_id = _parse_uuid(payload.get("conversation_id"))
                if conversation_id is None:
                    await _send_error(
                        websocket, "invalid_event", "conversation_id must be a UUID"
                    )
                    continue
                allowed, reason = await run_in_threadpool(
                    _typing_allowed, conversation_id, user_id
                )
                if not allowed:
                    if reason == "forbidden":
                        await _send_error(websocket, "forbidden", "Conversation not found")
                    continue
                await start_typing(conversation_id, user_id, display_name)
                continue

            if event_type == "typing.stopped":
                conversation_id = _parse_uuid(payload.get("conversation_id"))
                if conversation_id is None:
                    await _send_error(
                        websocket, "invalid_event", "conversation_id must be a UUID"
                    )
                    continue
                await stop_typing(conversation_id, user_id)
                continue

            if event_type == "conversation.join":
                conversation_id = _parse_uuid(payload.get("conversation_id"))
                if conversation_id is None:
                    await _send_error(
                        websocket, "invalid_event", "conversation_id must be a UUID"
                    )
                    continue
                if not await run_in_threadpool(_is_member, conversation_id, user_id):
                    await _send_error(websocket, "forbidden", "Conversation not found")
                    continue
                manager.join(websocket, conversation_id)
                await websocket.send_json(
                    make_event("conversation.joined", conversation_id=str(conversation_id))
                )
                continue

            if event_type == "conversation.leave":
                conversation_id = _parse_uuid(payload.get("conversation_id"))
                if conversation_id is None:
                    await _send_error(
                        websocket, "invalid_event", "conversation_id must be a UUID"
                    )
                    continue
                await stop_typing(conversation_id, user_id)
                manager.leave(websocket, conversation_id)
                await websocket.send_json(
                    make_event("conversation.left", conversation_id=str(conversation_id))
                )
                continue

            if event_type == "message.send":
                conversation_id = _parse_uuid(payload.get("conversation_id"))
                if conversation_id is None:
                    await _send_error(
                        websocket,
                        "invalid_event",
                        "conversation_id must be a UUID",
                        client_message_id=payload.get("client_message_id"),
                    )
                    continue

                try:
                    request = SendMessageRequest(
                        content=payload.get("content") or "",
                        client_message_id=payload.get("client_message_id"),
                        attachment_ids=payload.get("attachment_ids") or [],
                        reply_to_message_id=payload.get("reply_to_message_id"),
                    )
                except ValidationError as exc:
                    await websocket.send_json(
                        make_event(
                            "message.delivery_failed",
                            conversation_id=str(conversation_id),
                            client_message_id=payload.get("client_message_id"),
                            code="invalid_content",
                            detail=exc.errors()[0].get("msg", "Invalid message content"),
                        )
                    )
                    continue

                if not state.allow_message():
                    await websocket.send_json(
                        make_event(
                            "message.delivery_failed",
                            conversation_id=str(conversation_id),
                            client_message_id=request.client_message_id,
                            code="rate_limited",
                            detail="Too many messages. Try again shortly.",
                        )
                    )
                    continue

                client_message_id = request.client_message_id or uuid.uuid4().hex
                await websocket.send_json(
                    make_event(
                        "message.accepted",
                        conversation_id=str(conversation_id),
                        client_message_id=client_message_id,
                    )
                )

                try:
                    message, _participants, created = await run_in_threadpool(
                        _persist_message,
                        user_id,
                        conversation_id,
                        request.content,
                        client_message_id,
                        request.attachment_ids,
                        request.reply_to_message_id,
                    )
                except HTTPException as exc:
                    code = "forbidden" if exc.status_code in (401, 403, 404) else "invalid_content"
                    await websocket.send_json(
                        make_event(
                            "message.delivery_failed",
                            conversation_id=str(conversation_id),
                            client_message_id=client_message_id,
                            code=code,
                            detail=str(exc.detail),
                        )
                    )
                    continue
                except Exception:
                    logger.exception("websocket message persistence failed")
                    await websocket.send_json(
                        make_event(
                            "message.delivery_failed",
                            conversation_id=str(conversation_id),
                            client_message_id=client_message_id,
                            code="persistence_failed",
                            detail="Message could not be saved. Please retry.",
                        )
                    )
                    continue

                manager.join(websocket, conversation_id)
                await websocket.send_json(
                    make_event(
                        "message.acknowledged",
                        conversation_id=str(conversation_id),
                        message_id=str(message.id),
                        client_message_id=client_message_id,
                        duplicate=not created,
                        message=message.model_dump(mode="json"),
                    )
                )
                if created:
                    await notify_new_message(conversation_id, message.id)
                continue

            await _send_error(
                websocket, "invalid_event", f"Unknown event type: {event_type!r}"
            )
    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("realtime socket failed")
    finally:
        await clear_typing_for_user(user_id)
        last_socket = await manager.disconnect(websocket)
        if last_socket:
            last_seen = await run_in_threadpool(_mark_last_seen, user_id)
            await notify_presence(user_id, False, last_seen)
