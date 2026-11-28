import asyncio
import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select
from starlette.websockets import WebSocketDisconnect

from app.auth.tokens import digest_secret
from app.models import AuthSession, Message
from app.realtime import ConnectionState, manager
from tests.test_conversations import login, register


def _cookie_headers(client):
    token = client.cookies.get("engage_session")
    assert token
    return {"cookie": f"engage_session={token}"}


def _receive_until(websocket, wanted: str, attempts: int = 30):
    seen = []
    for _ in range(attempts):
        event = websocket.receive_json()
        seen.append(event.get("type"))
        if event.get("type") == wanted:
            return event
    raise AssertionError(f"Did not receive {wanted}; saw {seen}")


def _setup_pair(client, mailer):
    register(client, mailer, "alice@example.com", "alice")
    register(client, mailer, "bob@example.com", "bob")
    alice = login(client, "alice@example.com")
    bob_id = client.get("/api/users/bob").json()["id"]
    conversation = client.post(
        "/api/conversations", json={"participant_id": bob_id}
    ).json()
    return alice, bob_id, conversation


def test_connection_established_and_heartbeat(client, fake_mailer):
    register(client, fake_mailer, "alice@example.com", "alice")
    alice = login(client, "alice@example.com")

    with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as socket:
        established = socket.receive_json()
        assert established["type"] == "connection.established"
        assert established["user_id"] == alice["id"]
        assert established["conversation_ids"] == []
        assert established["event_id"]
        assert established["timestamp"]

        socket.send_json({"type": "ping"})
        pong = _receive_until(socket, "pong")
        assert pong["event_id"]
        assert pong["timestamp"]


def test_unauthenticated_connection_is_rejected(client):
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/api/ws") as socket:
            socket.receive_json()
    assert exc.value.code == 4401


def test_realtime_send_delivery_ack_persistence_and_duplicate(client, fake_mailer, session_factory):
    alice, _, conversation = _setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as alice_socket:
        assert alice_socket.receive_json()["type"] == "connection.established"

        bob = login(client, "bob@example.com")
        with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as bob_socket:
            assert bob_socket.receive_json()["type"] == "connection.established"

            bob_socket.send_json(
                {
                    "type": "message.send",
                    "conversation_id": conversation_id,
                    "content": "hello over the socket",
                    "client_message_id": "client-key-1",
                }
            )
            accepted = _receive_until(bob_socket, "message.accepted")
            assert accepted["client_message_id"] == "client-key-1"
            acknowledged = _receive_until(bob_socket, "message.acknowledged")
            assert acknowledged["duplicate"] is False
            assert acknowledged["message"]["content"] == "hello over the socket"
            assert acknowledged["message"]["sender"]["id"] == bob["id"]
            message_id = acknowledged["message_id"]

            pushed = _receive_until(alice_socket, "message.new")
            assert pushed["message_id"] == message_id
            assert pushed["message"]["content"] == "hello over the socket"
            assert pushed["message"]["sender"]["id"] == bob["id"]
            assert pushed["event_id"] and pushed["timestamp"]

            delivered = _receive_until(bob_socket, "message.delivered")
            assert delivered["message_id"] == message_id
            assert delivered["user_id"] == alice["id"]

            with session_factory() as db:
                stored = db.scalar(
                    select(Message).where(Message.client_message_id == "client-key-1")
                )
                assert stored is not None
                assert str(stored.id) == message_id
                assert stored.sender_id == uuid.UUID(bob["id"])
                assert stored.content == "hello over the socket"

            # Idempotent replay: same client key, no second row, same message id.
            bob_socket.send_json(
                {
                    "type": "message.send",
                    "conversation_id": conversation_id,
                    "content": "hello over the socket",
                    "client_message_id": "client-key-1",
                }
            )
            _receive_until(bob_socket, "message.accepted")
            replay = _receive_until(bob_socket, "message.acknowledged")
            assert replay["duplicate"] is True
            assert replay["message_id"] == message_id
            with session_factory() as db:
                assert (
                    db.scalar(
                        select(func.count())
                        .select_from(Message)
                        .where(Message.client_message_id == "client-key-1")
                    )
                    == 1
                )

            # Invalid content and unknown events are rejected without inserting.
            bob_socket.send_json(
                {
                    "type": "message.send",
                    "conversation_id": conversation_id,
                    "content": "   ",
                    "client_message_id": "empty",
                }
            )
            failure = _receive_until(bob_socket, "message.delivery_failed")
            assert failure["code"] == "invalid_content"

            bob_socket.send_json({"type": "does.not.exist"})
            error = _receive_until(bob_socket, "connection.error")
            assert error["code"] == "invalid_event"

            # A conversation the user does not belong to cannot be joined.
            register(client, fake_mailer, "carol@example.com", "carol")
            login(client, "carol@example.com")
            carol_id = client.get("/api/users/carol").json()["id"]
            login(client, "alice@example.com")
            other = client.post("/api/conversations", json={"participant_id": carol_id}).json()
            bob_socket.send_json(
                {"type": "conversation.join", "conversation_id": other["id"]}
            )
            forbidden = _receive_until(bob_socket, "connection.error")
            assert forbidden["code"] == "forbidden"

            bob_socket.send_json(
                {"type": "conversation.leave", "conversation_id": conversation_id}
            )
            assert _receive_until(bob_socket, "conversation.left")["conversation_id"] == conversation_id


def test_multiple_connections_and_cleanup(client, fake_mailer):
    alice, _, conversation = _setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as first:
        assert first.receive_json()["type"] == "connection.established"
        with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as second:
            assert second.receive_json()["type"] == "connection.established"
            assert manager.is_online(uuid.UUID(alice["id"]))

            login(client, "bob@example.com")
            with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as bob_socket:
                assert bob_socket.receive_json()["type"] == "connection.established"
                bob_socket.send_json(
                    {
                        "type": "message.send",
                        "conversation_id": conversation_id,
                        "content": "both sockets",
                        "client_message_id": "multi-1",
                    }
                )
                first_events = _receive_until(first, "message.new")
                second_events = _receive_until(second, "message.new")
                assert first_events["message_id"] == second_events["message_id"]

        # One of the user's two sockets is gone; the user stays online.
        assert manager.is_online(uuid.UUID(alice["id"]))
    # Last socket closed: cleanup removes the user.
    assert not manager.is_online(uuid.UUID(alice["id"]))


def test_reconnect_and_missed_message_recovery(client, fake_mailer):
    _, bob_id, conversation = _setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    login(client, "bob@example.com")
    first_page = client.get(f"/api/conversations/{conversation_id}/messages").json()
    assert first_page["items"] == []

    login(client, "alice@example.com")
    first = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "before disconnect", "client_message_id": "recover-1"},
    )
    assert first.status_code == 201
    first_id = first.json()["id"]

    # Bob reconnects and receives the persisted backlog via cursor recovery.
    login(client, "bob@example.com")
    with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as socket:
        established = socket.receive_json()
        assert established["type"] == "connection.established"
        assert conversation_id in established["conversation_ids"]

        recovery = client.get(
            f"/api/conversations/{conversation_id}/messages/recovery",
            params={"after_id": str(uuid.uuid4())},
        )
        # An unknown cursor is rejected rather than silently returning everything.
        assert recovery.status_code == 404

        recovered = client.get(
            f"/api/conversations/{conversation_id}/messages/recovery",
            params={"after_id": first_id},
        )
        assert recovered.status_code == 200
        assert recovered.json()["items"] == []
        assert recovered.json()["latest_id"] == first_id

        # Message sent while the socket is idle is still recoverable by ID.
        login(client, "alice@example.com")
        second = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={"content": "missed message", "client_message_id": "recover-2"},
        )
        assert second.status_code == 201
        second_id = second.json()["id"]

        login(client, "bob@example.com")
        recovered = client.get(
            f"/api/conversations/{conversation_id}/messages/recovery",
            params={"after_id": first_id},
        ).json()
        assert [item["id"] for item in recovered["items"]] == [second_id]
        assert recovered["latest_id"] == second_id

        again = client.get(
            f"/api/conversations/{conversation_id}/messages/recovery",
            params={"after_id": second_id},
        ).json()
        assert again["items"] == []
        assert again["latest_id"] == second_id


def test_rest_send_is_idempotent(client, fake_mailer, session_factory):
    _, _, conversation = _setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]
    payload = {"content": "rest dedupe", "client_message_id": "rest-key-1"}

    first = client.post(f"/api/conversations/{conversation_id}/messages", json=payload)
    second = client.post(f"/api/conversations/{conversation_id}/messages", json=payload)

    assert first.status_code == 201
    assert second.status_code == 200
    assert first.json()["id"] == second.json()["id"]
    with session_factory() as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(Message)
                .where(Message.client_message_id == "rest-key-1")
            )
            == 1
        )


def test_expired_session_cannot_open_socket(client, fake_mailer, session_factory):
    register(client, fake_mailer, "alice@example.com", "alice")
    login(client, "alice@example.com")
    raw = client.cookies.get("engage_session")
    with session_factory() as db:
        session = db.get(AuthSession, digest_secret(raw))
        session.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()

    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as socket:
            socket.receive_json()
    assert exc.value.code == 4401


def test_stale_and_expired_connections_are_closed():
    class FakeSocket:
        def __init__(self):
            self.closed: int | None = None

        async def close(self, code: int):
            self.closed = code

    stale = FakeSocket()
    expired = FakeSocket()
    now = time.monotonic()
    manager._states[stale] = ConnectionState(
        user_id=uuid.uuid4(), websocket=stale, expires_at=None, last_seen=now - 1000
    )
    manager._states[expired] = ConnectionState(
        user_id=uuid.uuid4(),
        websocket=expired,
        expires_at=datetime.now(UTC) - timedelta(minutes=1),
        last_seen=now,
    )
    try:
        assert asyncio.run(manager.close_stale(now=now)) >= 1
        assert stale.closed == 4408
        assert asyncio.run(manager.close_expired_sessions()) >= 1
        assert expired.closed == 4401
    finally:
        manager._states.pop(stale, None)
        manager._states.pop(expired, None)


def test_websocket_message_with_attachment(client, fake_mailer, upload_settings):
    register(client, fake_mailer, "alice@example.com", "alice")
    register(client, fake_mailer, "bob@example.com", "bob")
    login(client, "alice@example.com")
    bob_id = client.get("/api/users/bob").json()["id"]
    conversation = client.post("/api/conversations", json={"participant_id": bob_id}).json()
    from tests.test_profiles import png_bytes

    attachment = client.post(
        "/api/attachments",
        files={"file": ("socket.png", png_bytes(), "image/png")},
    ).json()

    with client.websocket_connect("/api/ws", headers=_cookie_headers(client)) as socket:
        assert socket.receive_json()["type"] == "connection.established"
        socket.send_json(
            {
                "type": "message.send",
                "conversation_id": conversation["id"],
                "content": "",
                "client_message_id": "attachment-ws",
                "attachment_ids": [attachment["id"]],
            }
        )
        ack = _receive_until(socket, "message.acknowledged")
        assert ack["message"]["attachments"][0]["id"] == attachment["id"]
        assert ack["message"]["content"] == ""
