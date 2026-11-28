import asyncio
import time
import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import select

from app.models import User
from app.realtime import manager, notify_presence
from tests.test_conversations import login, register


def _cookie_headers(client):
    token = client.cookies.get("engage_session")
    assert token
    return {"cookie": f"engage_session={token}"}


def _receive_until(websocket, wanted, attempts=40):
    seen = []
    for _ in range(attempts):
        event = websocket.receive_json()
        seen.append(event.get("type"))
        if event.get("type") == wanted:
            return event
    raise AssertionError(f"Did not receive {wanted}; saw {seen}")


def _open_socket(client):
    context = client.websocket_connect("/api/ws", headers=_cookie_headers(client))
    socket = context.__enter__()
    assert socket.receive_json()["type"] == "connection.established"
    return context, socket


@pytest.fixture
def presence_spy(monkeypatch):
    calls = []
    original = manager.send_to_users

    async def spy(user_ids, payload):
        calls.append({"users": list(user_ids), "event": payload})
        await original(user_ids, payload)

    monkeypatch.setattr(manager, "send_to_users", spy)
    return calls


def _pair(client, mailer):
    register(client, mailer, "alice@example.com", "alice")
    register(client, mailer, "bob@example.com", "bob")
    alice = login(client, "alice@example.com")
    bob_id = client.get("/api/users/bob").json()["id"]
    conversation = client.post("/api/conversations", json={"participant_id": bob_id}).json()
    return alice, bob_id, conversation


def test_presence_online_offline_and_last_seen(client, fake_mailer, session_factory, presence_spy):
    alice, bob_id, _ = _pair(client, fake_mailer)
    context_a, alice_socket = _open_socket(client)

    login(client, "bob@example.com")
    context_b, _ = _open_socket(client)
    time.sleep(0.3)
    online = _receive_until(alice_socket, "presence.online")
    assert online["user_id"] == bob_id
    assert online["event_id"] and online["timestamp"]

    context_b.__exit__(None, None, None)
    time.sleep(0.2)
    offline_events = [
        call["event"]
        for call in presence_spy
        if call["event"]["type"] == "presence.offline"
        and call["event"]["user_id"] == bob_id
    ]
    assert len(offline_events) == 1
    with session_factory() as db:
        assert db.get(User, uuid.UUID(bob_id)).last_seen_at is not None

    context_a.__exit__(None, None, None)


def test_last_seen_event_respects_privacy(
    client, fake_mailer, session_factory, presence_spy
):
    _, bob_id, _ = _pair(client, fake_mailer)
    now = datetime.now(UTC)

    asyncio.run(notify_presence(uuid.UUID(bob_id), False, now))
    types = [call["event"]["type"] for call in presence_spy]
    assert "presence.offline" in types
    assert "presence.last_seen" in types
    last_seen = next(
        call["event"] for call in presence_spy if call["event"]["type"] == "presence.last_seen"
    )
    assert last_seen["last_seen_at"]

    presence_spy.clear()
    with session_factory() as db:
        bob = db.get(User, uuid.UUID(bob_id))
        bob.show_online_status = False
        bob.show_last_seen = False
        db.commit()
    asyncio.run(notify_presence(uuid.UUID(bob_id), False, now))
    assert presence_spy == []


def test_multiple_devices_emit_one_online_and_offline_only_after_last(
    client, fake_mailer, session_factory, presence_spy
):
    alice, _, _ = _pair(client, fake_mailer)
    first_context, _ = _open_socket(client)
    second_context, _ = _open_socket(client)

    online_events = [
        call for call in presence_spy if call["event"]["type"] == "presence.online"
    ]
    assert len(online_events) == 1

    first_context.__exit__(None, None, None)
    assert not [
        call for call in presence_spy if call["event"]["type"] == "presence.offline"
    ]
    with session_factory() as db:
        assert db.get(User, uuid.UUID(alice["id"])).last_seen_at is None

    second_context.__exit__(None, None, None)
    offline_events = [
        call for call in presence_spy if call["event"]["type"] == "presence.offline"
    ]
    assert len(offline_events) == 1
    with session_factory() as db:
        assert db.get(User, uuid.UUID(alice["id"])).last_seen_at is not None


def test_typing_started_stopped_timeout_disconnect_and_leave(
    client, fake_mailer, monkeypatch, presence_spy
):
    alice, bob_id, conversation = _pair(client, fake_mailer)
    conversation_id = conversation["id"]
    context_a, alice_socket = _open_socket(client)

    login(client, "bob@example.com")
    context_b, bob_socket = _open_socket(client)
    _receive_until(alice_socket, "presence.online")

    bob_socket.send_json(
        {"type": "typing.started", "conversation_id": conversation_id}
    )
    started = _receive_until(alice_socket, "typing.started")
    assert started["user_id"] == bob_id
    assert started["display_name"] == "bob"
    assert started["conversation_id"] == conversation_id

    bob_socket.send_json(
        {"type": "typing.stopped", "conversation_id": conversation_id}
    )
    stopped = _receive_until(alice_socket, "typing.stopped")
    assert stopped["user_id"] == bob_id

    monkeypatch.setattr("app.realtime.TYPING_TIMEOUT_SECONDS", 0.2)
    time.sleep(1.1)
    bob_socket.send_json(
        {"type": "typing.started", "conversation_id": conversation_id}
    )
    _receive_until(alice_socket, "typing.started")
    expired = _receive_until(alice_socket, "typing.stopped")
    assert expired["user_id"] == bob_id

    monkeypatch.setattr("app.realtime.TYPING_TIMEOUT_SECONDS", 5.0)
    presence_spy.clear()
    time.sleep(1.1)
    bob_socket.send_json(
        {"type": "typing.started", "conversation_id": conversation_id}
    )
    _receive_until(alice_socket, "typing.started")
    context_b.__exit__(None, None, None)
    time.sleep(0.2)
    cleared = [
        call["event"]
        for call in presence_spy
        if call["event"]["type"] == "typing.stopped"
        and call["event"]["user_id"] == bob_id
    ]
    assert len(cleared) == 1

    context_a.__exit__(None, None, None)


def test_typing_stops_when_leaving_conversation(client, fake_mailer):
    _, bob_id, conversation = _pair(client, fake_mailer)
    conversation_id = conversation["id"]
    context_a, alice_socket = _open_socket(client)
    login(client, "bob@example.com")
    context_b, bob_socket = _open_socket(client)
    _receive_until(alice_socket, "presence.online")

    bob_socket.send_json(
        {"type": "typing.started", "conversation_id": conversation_id}
    )
    _receive_until(alice_socket, "typing.started")
    bob_socket.send_json(
        {"type": "conversation.leave", "conversation_id": conversation_id}
    )
    _receive_until(alice_socket, "typing.stopped")
    assert bob_id

    context_b.__exit__(None, None, None)
    context_a.__exit__(None, None, None)


def test_typing_is_conversation_scoped_and_requires_membership(
    client, fake_mailer, presence_spy
):
    register(client, fake_mailer, "alice@example.com", "alice")
    register(client, fake_mailer, "bob@example.com", "bob")
    register(client, fake_mailer, "carol@example.com", "carol")
    alice = login(client, "alice@example.com")
    bob_id = client.get("/api/users/bob").json()["id"]
    carol_id = client.get("/api/users/carol").json()["id"]
    first = client.post("/api/conversations", json={"participant_id": bob_id}).json()
    second = client.post("/api/conversations", json={"participant_id": carol_id}).json()

    context_a, alice_socket = _open_socket(client)
    login(client, "bob@example.com")
    context_b, bob_socket = _open_socket(client)
    login(client, "carol@example.com")
    context_c, carol_socket = _open_socket(client)
    _receive_until(alice_socket, "presence.online")

    presence_spy.clear()
    bob_socket.send_json({"type": "typing.started", "conversation_id": first["id"]})
    time.sleep(0.2)
    typing_events = [
        call for call in presence_spy if call["event"]["type"] == "typing.started"
    ]
    assert len(typing_events) == 1
    assert set(typing_events[0]["users"]) == {uuid.UUID(alice["id"])}

    # Carol is not a member of Bob and Alice's conversation.
    time.sleep(1.1)
    bob_socket.send_json({"type": "typing.started", "conversation_id": second["id"]})
    error = _receive_until(bob_socket, "connection.error")
    assert error["code"] == "forbidden"

    context_c.__exit__(None, None, None)
    context_b.__exit__(None, None, None)
    context_a.__exit__(None, None, None)


def test_presence_privacy_hides_online_last_seen_and_typing(
    client, fake_mailer, presence_spy
):
    alice, bob_id, conversation = _pair(client, fake_mailer)
    conversation_id = conversation["id"]

    login(client, "bob@example.com")
    client.patch(
        "/api/users/me/settings",
        json={"show_online_status": False, "show_last_seen": False},
    )
    login(client, "alice@example.com")
    context_a, alice_socket = _open_socket(client)
    login(client, "bob@example.com")
    context_b, bob_socket = _open_socket(client)

    assert not [
        call
        for call in presence_spy
        if call["event"]["type"] == "presence.online"
        and call["event"]["user_id"] == bob_id
    ]

    login(client, "alice@example.com")
    detail = client.get(f"/api/conversations/{conversation_id}").json()
    bob_summary = next(
        person for person in detail["participants"] if person["id"] == bob_id
    )
    assert bob_summary["is_online"] is False
    assert bob_summary["last_seen_at"] is None
    profile = client.get("/api/users/bob").json()
    assert profile["is_online"] is False
    assert profile["last_seen_at"] is None

    login(client, "bob@example.com")
    presence_spy.clear()
    bob_socket.send_json({"type": "typing.started", "conversation_id": conversation_id})
    time.sleep(0.3)
    assert not [
        call for call in presence_spy if call["event"]["type"] == "typing.started"
    ]

    context_b.__exit__(None, None, None)
    assert not [
        call
        for call in presence_spy
        if call["event"]["type"] in {"presence.offline", "presence.last_seen"}
        and call["event"]["user_id"] == bob_id
    ]
    context_a.__exit__(None, None, None)


def test_blocked_users_do_not_receive_presence(client, fake_mailer, presence_spy):
    _, bob_id, conversation = _pair(client, fake_mailer)
    client.post("/api/users/me/blocked", json={"user_id": bob_id})

    context_a, _ = _open_socket(client)
    login(client, "bob@example.com")
    presence_spy.clear()
    context_b, _ = _open_socket(client)
    time.sleep(0.2)
    assert not [
        call
        for call in presence_spy
        if call["event"]["type"] == "presence.online"
        and call["event"]["user_id"] == bob_id
    ]
    login(client, "alice@example.com")
    detail = client.get(f"/api/conversations/{conversation['id']}").json()
    bob_summary = next(person for person in detail["participants"] if person["id"] == bob_id)
    assert bob_summary["is_online"] is False
    assert bob_summary["last_seen_at"] is None

    context_b.__exit__(None, None, None)
    context_a.__exit__(None, None, None)


def test_reconnection_restores_online_presence(client, fake_mailer, presence_spy):
    _, bob_id, conversation = _pair(client, fake_mailer)
    context_a, alice_socket = _open_socket(client)

    login(client, "bob@example.com")
    context_b, _ = _open_socket(client)
    _receive_until(alice_socket, "presence.online")
    context_b.__exit__(None, None, None)
    time.sleep(0.2)
    assert [
        call
        for call in presence_spy
        if call["event"]["type"] == "presence.offline"
        and call["event"]["user_id"] == bob_id
    ]

    context_b_again, _ = _open_socket(client)
    _receive_until(alice_socket, "presence.online")

    login(client, "alice@example.com")
    detail = client.get(f"/api/conversations/{conversation['id']}").json()
    bob_summary = next(person for person in detail["participants"] if person["id"] == bob_id)
    assert bob_summary["is_online"] is True

    context_b_again.__exit__(None, None, None)
    context_a.__exit__(None, None, None)
