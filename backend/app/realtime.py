from __future__ import annotations

import asyncio
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import UUID

from fastapi import WebSocket
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from sqlalchemy.orm import joinedload

from app.db.session import SessionLocal
from app.models import Conversation, Message, User
from app.services.conversations import (
    conversation_partner_ids,
    conversation_participant_ids,
    mark_conversation_delivered,
    message_summary_for_viewer,
    peer_user_ids,
)
from app.services.profile import touch_last_seen

STALE_AFTER_SECONDS = 75
HEARTBEAT_INTERVAL_SECONDS = 15
TYPING_TIMEOUT_SECONDS = 5.0
MESSAGE_RATE_LIMIT = 30
MESSAGE_RATE_WINDOW_SECONDS = 60


def make_event(event_type: str, **fields: object) -> dict:
    """Every server event shares this envelope."""
    return {
        "type": event_type,
        "event_id": str(uuid.uuid4()),
        "timestamp": datetime.now(UTC).isoformat(),
        **fields,
    }


@dataclass
class ConnectionState:
    user_id: UUID
    websocket: WebSocket
    expires_at: datetime | None
    joined: set[UUID] = field(default_factory=set)
    last_seen: float = field(default_factory=time.monotonic)
    message_times: deque[float] = field(default_factory=deque)

    def allow_message(self) -> bool:
        now = time.monotonic()
        while (
            self.message_times
            and now - self.message_times[0] > MESSAGE_RATE_WINDOW_SECONDS
        ):
            self.message_times.popleft()
        if len(self.message_times) >= MESSAGE_RATE_LIMIT:
            return False
        self.message_times.append(now)
        return True


class ConnectionManager:
    """In-process WebSocket registry and conversation rooms.

    Suitable for one API worker. Multi-worker deployments require a shared
    pub/sub fan-out; the event contract does not change.
    """

    def __init__(self) -> None:
        self._connections: dict[UUID, set[WebSocket]] = {}
        self._states: dict[WebSocket, ConnectionState] = {}
        self._rooms: dict[UUID, set[WebSocket]] = {}
        self._lock = asyncio.Lock()
        self._heartbeat_task: asyncio.Task | None = None

    async def connect(
        self, user_id: UUID, websocket: WebSocket, expires_at: datetime | None
    ) -> tuple[ConnectionState, bool]:
        await websocket.accept()
        state = ConnectionState(user_id=user_id, websocket=websocket, expires_at=expires_at)
        async with self._lock:
            first_connection = not self._connections.get(user_id)
            self._connections.setdefault(user_id, set()).add(websocket)
            self._states[websocket] = state
        return state, first_connection

    async def disconnect(self, websocket: WebSocket) -> bool:
        """Remove a socket. Returns True when the user has no sockets left."""
        async with self._lock:
            state = self._states.pop(websocket, None)
            if state is None:
                return False
            for conversation_id in list(state.joined):
                sockets = self._rooms.get(conversation_id)
                if sockets is not None:
                    sockets.discard(websocket)
                    if not sockets:
                        self._rooms.pop(conversation_id, None)
            sockets = self._connections.get(state.user_id)
            if sockets is not None:
                sockets.discard(websocket)
                if not sockets:
                    self._connections.pop(state.user_id, None)
            return not self._connections.get(state.user_id)

    def state(self, websocket: WebSocket) -> ConnectionState | None:
        return self._states.get(websocket)

    def touch(self, websocket: WebSocket) -> None:
        state = self._states.get(websocket)
        if state is not None:
            state.last_seen = time.monotonic()

    def join(self, websocket: WebSocket, conversation_id: UUID) -> None:
        state = self._states.get(websocket)
        if state is None:
            return
        state.joined.add(conversation_id)
        self._rooms.setdefault(conversation_id, set()).add(websocket)

    def leave(self, websocket: WebSocket, conversation_id: UUID) -> None:
        state = self._states.get(websocket)
        if state is not None:
            state.joined.discard(conversation_id)
        sockets = self._rooms.get(conversation_id)
        if sockets is not None:
            sockets.discard(websocket)
            if not sockets:
                self._rooms.pop(conversation_id, None)

    def joined(self, websocket: WebSocket, conversation_id: UUID) -> bool:
        state = self._states.get(websocket)
        return bool(state and conversation_id in state.joined)

    def join_user_to_conversation(self, user_id: UUID, conversation_id: UUID) -> int:
        joined = 0
        for websocket in list(self._connections.get(user_id, ())):
            self.join(websocket, conversation_id)
            joined += 1
        return joined

    def is_online(self, user_id: UUID) -> bool:
        return bool(self._connections.get(user_id))

    def online_ids(self) -> set[UUID]:
        return set(self._connections)

    async def send_to_user(self, user_id: UUID, payload: dict) -> bool:
        return await self._send_sockets(list(self._connections.get(user_id, ())), payload)

    async def send_to_user_in_room(
        self, user_id: UUID, conversation_id: UUID, payload: dict
    ) -> bool:
        sockets = [
            websocket
            for websocket in self._connections.get(user_id, ())
            if self.joined(websocket, conversation_id)
        ]
        return await self._send_sockets(sockets, payload)

    async def send_to_users(self, user_ids: list[UUID], payload: dict) -> None:
        for user_id in user_ids:
            await self.send_to_user(user_id, payload)

    async def _send_sockets(self, sockets: list[WebSocket], payload: dict) -> bool:
        if not sockets:
            return False
        delivered = False
        dead: list[WebSocket] = []
        for socket in sockets:
            try:
                await socket.send_json(payload)
                delivered = True
            except Exception:
                dead.append(socket)
        for socket in dead:
            await self.disconnect(socket)
        return delivered

    async def close_user(self, user_id: UUID, code: int = 4401) -> int:
        sockets = list(self._connections.get(user_id, ()))
        for websocket in sockets:
            try:
                await websocket.close(code=code)
            except Exception:
                pass
        return len(sockets)

    async def close_stale(self, now: float | None = None) -> int:
        current = time.monotonic() if now is None else now
        stale = [
            state
            for state in list(self._states.values())
            if current - state.last_seen > STALE_AFTER_SECONDS
        ]
        for state in stale:
            try:
                await state.websocket.close(code=4408)
            except Exception:
                pass
        return len(stale)

    async def close_expired_sessions(self, now: datetime | None = None) -> int:
        current = now or datetime.now(UTC)
        expired = [
            state
            for state in list(self._states.values())
            if state.expires_at is not None
            and (state.expires_at.replace(tzinfo=UTC) if state.expires_at.tzinfo is None else state.expires_at)
            <= current
        ]
        for state in expired:
            try:
                await state.websocket.close(code=4401)
            except Exception:
                pass
        return len(expired)

    async def heartbeat_loop(self) -> None:
        try:
            while True:
                await asyncio.sleep(HEARTBEAT_INTERVAL_SECONDS)
                await self.close_stale()
                await self.close_expired_sessions()
        except asyncio.CancelledError:
            raise

    def start_heartbeat(self) -> None:
        loop = asyncio.get_running_loop()
        task = self._heartbeat_task
        if (
            task is not None
            and not task.done()
            and task.get_loop() is loop
            and not loop.is_closed()
        ):
            return
        self._heartbeat_task = loop.create_task(self.heartbeat_loop())

    async def stop_heartbeat(self) -> None:
        task = self._heartbeat_task
        if task is None:
            return
        current = asyncio.get_running_loop()
        if task.get_loop() is not current:
            # Multiple TestClients (or an old worker loop) must not cancel a
            # task owned by another event loop.
            if task.get_loop().is_closed():
                self._heartbeat_task = None
            return
        task.cancel()
        try:
            await task
        except (asyncio.CancelledError, RuntimeError):
            pass
        self._heartbeat_task = None


manager = ConnectionManager()


def _iso(value: datetime) -> str:
    return value.isoformat()


async def notify_new_message(conversation_id: UUID, message_id: UUID) -> None:
    """Persisted messages are fanned out to authorized room members only."""
    with SessionLocal() as db:
        message = db.scalar(
            select(Message).options(joinedload(Message.sender)).where(Message.id == message_id)
        )
        if message is None:
            return
        participants = conversation_participant_ids(db, conversation_id)
        for user_id in participants:
            if not manager.is_online(user_id):
                continue
            summary = message_summary_for_viewer(db, message, user_id)
            sent = await manager.send_to_user_in_room(
                user_id,
                conversation_id,
                make_event(
                    "message.new",
                    conversation_id=str(conversation_id),
                    message_id=str(message.id),
                    message=summary.model_dump(mode="json"),
                ),
            )
            if not sent or user_id == message.sender_id:
                continue
            mark_conversation_delivered(db, conversation_id, user_id, at=message.created_at)
            await manager.send_to_user(
                message.sender_id,
                make_event(
                    "message.delivered",
                    conversation_id=str(conversation_id),
                    message_id=str(message.id),
                    user_id=str(user_id),
                    delivered_at=_iso(message.created_at),
                ),
            )

    from app.services.push import send_message_pushes

    await run_in_threadpool(send_message_pushes, message_id)


async def notify_delivery(
    conversation_id: UUID, user_id: UUID, delivered_at: datetime, message_id: UUID | None = None
) -> None:
    with SessionLocal() as db:
        partners = conversation_partner_ids(db, conversation_id, user_id)
    payload = make_event(
        "message.delivered",
        conversation_id=str(conversation_id),
        user_id=str(user_id),
        delivered_at=_iso(delivered_at),
    )
    if message_id is not None:
        payload["message_id"] = str(message_id)
    await manager.send_to_users(partners, payload)


async def notify_read(conversation_id: UUID, user_id: UUID, last_read_at: datetime) -> None:
    with SessionLocal() as db:
        partners = conversation_partner_ids(db, conversation_id, user_id)
    await manager.send_to_users(
        partners,
        make_event(
            "message.read",
            conversation_id=str(conversation_id),
            user_id=str(user_id),
            last_read_at=_iso(last_read_at),
        ),
    )


async def notify_presence(
    user_id: UUID, online: bool, last_seen_at: datetime | None = None
) -> None:
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None:
            return
        peers = peer_user_ids(db, user_id)
        show_online = user.show_online_status
        show_last_seen = user.show_last_seen

    if not peers:
        return

    if online:
        if show_online:
            await manager.send_to_users(
                peers,
                make_event("presence.online", user_id=str(user_id)),
            )
        return

    if show_online:
        await manager.send_to_users(
            peers,
            make_event("presence.offline", user_id=str(user_id)),
        )
    if last_seen_at is not None and show_last_seen:
        await manager.send_to_users(
            peers,
            make_event(
                "presence.last_seen",
                user_id=str(user_id),
                last_seen_at=_iso(last_seen_at),
            ),
        )


async def notify_conversation_created(conversation_id: UUID) -> None:
    with SessionLocal() as db:
        conversation = db.get(Conversation, conversation_id)
        if conversation is None:
            return
        participants = conversation_participant_ids(db, conversation_id)
    for user_id in participants:
        if not manager.is_online(user_id):
            continue
        manager.join_user_to_conversation(user_id, conversation_id)
        await manager.send_to_user(
            user_id,
            make_event(
                "conversation.created",
                conversation_id=str(conversation_id),
                kind=conversation.kind,
                title=conversation.title,
            ),
        )


_typing_lock = asyncio.Lock()
_typing_tasks: dict[tuple[UUID, UUID], asyncio.Task] = {}


async def _broadcast_typing(
    conversation_id: UUID,
    user_id: UUID,
    event_type: str,
    display_name: str | None = None,
) -> None:
    with SessionLocal() as db:
        partners = conversation_partner_ids(db, conversation_id, user_id)
    if not partners:
        return
    fields: dict = {
        "conversation_id": str(conversation_id),
        "user_id": str(user_id),
    }
    if display_name is not None:
        fields["display_name"] = display_name
    await manager.send_to_users(partners, make_event(event_type, **fields))


async def _expire_typing(conversation_id: UUID, user_id: UUID) -> None:
    key = (conversation_id, user_id)
    try:
        await asyncio.sleep(TYPING_TIMEOUT_SECONDS)
        async with _typing_lock:
            if _typing_tasks.get(key) is not asyncio.current_task():
                return
            _typing_tasks.pop(key, None)
        await _broadcast_typing(conversation_id, user_id, "typing.stopped")
    except asyncio.CancelledError:
        return


async def start_typing(conversation_id: UUID, user_id: UUID, display_name: str) -> None:
    key = (conversation_id, user_id)
    async with _typing_lock:
        existing = _typing_tasks.get(key)
        already_typing = existing is not None and not existing.done()
        if existing is not None:
            existing.cancel()
        _typing_tasks[key] = asyncio.create_task(_expire_typing(conversation_id, user_id))
    if not already_typing:
        await _broadcast_typing(conversation_id, user_id, "typing.started", display_name)


async def stop_typing(conversation_id: UUID, user_id: UUID) -> None:
    key = (conversation_id, user_id)
    async with _typing_lock:
        task = _typing_tasks.pop(key, None)
    if task is None:
        return
    task.cancel()
    await _broadcast_typing(conversation_id, user_id, "typing.stopped")


async def clear_typing_for_user(user_id: UUID) -> None:
    async with _typing_lock:
        keys = [key for key in _typing_tasks if key[1] == user_id]
    for conversation_id, _ in keys:
        await stop_typing(conversation_id, user_id)


async def notify_privacy_presence(user_id: UUID) -> None:
    """Re-broadcast presence after a visibility setting changes."""
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None:
            return
        peers = peer_user_ids(db, user_id)
        if not peers:
            return
        online = manager.is_online(user_id)
        show_online = user.show_online_status
        show_last_seen = user.show_last_seen
        last_seen_at = user.last_seen_at

    if show_online and online:
        await manager.send_to_users(
            peers, make_event("presence.online", user_id=str(user_id))
        )
    else:
        await manager.send_to_users(
            peers, make_event("presence.offline", user_id=str(user_id))
        )

    await manager.send_to_users(
        peers,
        make_event(
            "presence.last_seen",
            user_id=str(user_id),
            last_seen_at=_iso(last_seen_at) if show_last_seen and last_seen_at else None,
        ),
    )


async def notify_message_deleted(conversation_id: UUID, message_id: UUID) -> None:
    with SessionLocal() as db:
        participants = conversation_participant_ids(db, conversation_id)
    await manager.send_to_users(
        participants,
        make_event(
            "message.deleted",
            conversation_id=str(conversation_id),
            message_id=str(message_id),
        ),
    )


async def notify_reaction(conversation_id: UUID, message_id: UUID) -> None:
    with SessionLocal() as db:
        message = db.scalar(
            select(Message).options(joinedload(Message.sender)).where(Message.id == message_id)
        )
        if message is None:
            return
        participants = conversation_participant_ids(db, conversation_id)
        for user_id in participants:
            if not manager.is_online(user_id):
                continue
            summary = message_summary_for_viewer(db, message, user_id)
            await manager.send_to_user(
                user_id,
                make_event(
                    "message.reaction",
                    conversation_id=str(conversation_id),
                    message_id=str(message_id),
                    message=summary.model_dump(mode="json"),
                ),
            )


async def notify_conversation_updated(conversation_id: UUID) -> None:
    with SessionLocal() as db:
        participants = conversation_participant_ids(db, conversation_id)
    await manager.send_to_users(
        participants,
        make_event("conversation.updated", conversation_id=str(conversation_id)),
    )
