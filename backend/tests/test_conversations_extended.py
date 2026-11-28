from datetime import datetime
from uuid import UUID

from sqlalchemy import select

from app.models import Message, User
from tests.test_conversations import login, register, setup_pair


def _ids(client, *usernames):
    return [client.get(f"/api/users/{username}").json()["id"] for username in usernames]


def test_delivery_then_read_status_progression(client, fake_mailer):
    _, _, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    sent = client.post(
        f"/api/conversations/{conversation_id}/messages", json={"content": "status check"}
    ).json()
    assert sent["status"] == "sent"
    assert sent["is_delivered"] is False

    login(client, "bob@example.com")
    incoming = client.get(f"/api/conversations/{conversation_id}/messages").json()["items"][0]
    assert incoming["is_delivered"] is True
    assert incoming["is_read"] is False
    assert incoming["status"] == "delivered"

    login(client, "alice@example.com")
    outgoing = client.get(f"/api/conversations/{conversation_id}/messages").json()["items"][0]
    assert outgoing["is_delivered"] is True
    assert outgoing["is_read"] is False
    assert outgoing["status"] == "delivered"
    assert client.get("/api/conversations").json()[0]["last_message"]["status"] == "delivered"

    login(client, "bob@example.com")
    client.post(f"/api/conversations/{conversation_id}/read")

    login(client, "alice@example.com")
    final = client.get(f"/api/conversations/{conversation_id}/messages").json()["items"][0]
    assert final["is_read"] is True
    assert final["status"] == "read"
    assert client.get("/api/conversations").json()[0]["last_message"]["status"] == "read"


def test_group_conversation_lifecycle(client, fake_mailer, session_factory):
    for email, username in (
        ("alice@example.com", "alice"),
        ("bob@example.com", "bob"),
        ("carol@example.com", "carol"),
    ):
        register(client, fake_mailer, email, username)
    login(client, "alice@example.com")
    bob_id, carol_id = _ids(client, "bob", "carol")

    created = client.post(
        "/api/conversations/group",
        json={"title": "Project Team", "participant_ids": [bob_id, carol_id]},
    )
    assert created.status_code == 201, created.text
    group = created.json()
    assert group["kind"] == "group"
    assert group["title"] == "Project Team"
    assert group["other_participant"] is None
    assert {person["username"] for person in group["participants"]} == {"alice", "bob", "carol"}

    assert client.get("/api/conversations").json()[0]["id"] == group["id"]

    client.post(
        f"/api/conversations/{group['id']}/messages", json={"content": "hello team"}
    )

    login(client, "bob@example.com")
    assert client.get("/api/conversations").json()[0]["unread_count"] == 1
    assert (
        client.get(f"/api/conversations/{group['id']}/messages").json()["items"][0]["content"]
        == "hello team"
    )
    assert client.post(f"/api/conversations/{group['id']}/read").json()["unread_count"] == 0

    login(client, "alice@example.com")
    one_reader = client.get(f"/api/conversations/{group['id']}/messages").json()["items"][0]
    assert one_reader["status"] == "sent"

    login(client, "carol@example.com")
    assert len(client.get(f"/api/conversations/{group['id']}/messages").json()["items"]) == 1
    login(client, "alice@example.com")
    all_delivered = client.get(f"/api/conversations/{group['id']}/messages").json()["items"][0]
    assert all_delivered["status"] == "delivered"

    login(client, "carol@example.com")
    assert client.post(f"/api/conversations/{group['id']}/read").json()["unread_count"] == 0

    login(client, "alice@example.com")
    fully_read = client.get(f"/api/conversations/{group['id']}/messages").json()["items"][0]
    assert fully_read["status"] == "read"

    register(client, fake_mailer, "mallory@example.com", "mallory")
    login(client, "mallory@example.com")
    assert client.get(f"/api/conversations/{group['id']}").status_code == 404

    with session_factory() as db:
        assert db.scalar(select(User).where(User.username == "mallory")) is not None


def test_group_validation(client, fake_mailer, session_factory):
    register(client, fake_mailer, "alice@example.com", "alice")
    register(client, fake_mailer, "bob@example.com", "bob")
    login(client, "alice@example.com")
    me = client.get("/api/users/me").json()
    bob_id = _ids(client, "bob")[0]

    assert (
        client.post(
            "/api/conversations/group", json={"title": "  ", "participant_ids": [bob_id, str(me["id"])]}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/conversations/group", json={"title": "Small", "participant_ids": [bob_id]}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/conversations/group",
            json={"title": "Mine", "participant_ids": [bob_id, me["id"]]},
        ).status_code
        == 400
    )

    with session_factory() as db:
        suspended = User(
            identity_provider="seed",
            identity_subject="seed:suspended-group-member",
            username="suspended-group-member",
            display_name="Suspended",
            is_suspended=True,
        )
        db.add(suspended)
        db.commit()
        suspended_id = str(suspended.id)

    assert (
        client.post(
            "/api/conversations/group",
            json={"title": "Blocked", "participant_ids": [bob_id, suspended_id]},
        ).status_code
        == 404
    )


def test_cursor_tiebreak_is_deterministic(client, fake_mailer, session_factory):
    _, _, conversation = setup_pair(client, fake_mailer)
    shared_time = datetime(2026, 1, 1, 12, 0, 0)

    with session_factory() as db:
        alice_row = db.scalar(select(User).where(User.username == "alice"))
        for content in ("tie one", "tie two"):
            db.add(
                Message(
                    conversation_id=UUID(conversation["id"]),
                    sender_id=alice_row.id,
                    content=content,
                    created_at=shared_time,
                )
            )
        db.commit()
        assert db.scalar(select(Message).where(Message.content == "tie one")) is not None

    first = client.get(
        f"/api/conversations/{conversation['id']}/messages", params={"limit": 1}
    ).json()
    assert len(first["items"]) == 1
    assert first["has_more"] is True

    second = client.get(
        f"/api/conversations/{conversation['id']}/messages",
        params={
            "limit": 1,
            "before": first["next_before"],
            "before_id": first["next_before_id"],
        },
    ).json()
    assert len(second["items"]) == 1
    ids = {first["items"][0]["id"], second["items"][0]["id"]}
    assert len(ids) == 2
    assert second["has_more"] is False
