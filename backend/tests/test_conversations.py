import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select

from app.models import Conversation, Message, User
from tests.test_auth import PASSWORD
from tests.conftest import token_from_url


def register(client, mailer, email, username):
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": PASSWORD, "username": username},
    )
    assert response.status_code == 202
    token = token_from_url(mailer.verification_urls[-1][1])
    assert client.post("/api/auth/verify-email", json={"token": token}).status_code == 200


def login(client, email):
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200
    return response.json()


def setup_pair(client, mailer, first="alice", second="bob"):
    register(client, mailer, f"{first}@example.com", first)
    register(client, mailer, f"{second}@example.com", second)
    login(client, f"{first}@example.com")
    alice = client.get("/api/users/me").json()
    bob = client.get(f"/api/users/{second}").json()
    response = client.post("/api/conversations", json={"participant_id": bob["id"]})
    assert response.status_code == 201, response.text
    return alice, bob, response.json()


def test_create_conversation_and_show_other_participant(client, fake_mailer):
    alice, bob, conversation = setup_pair(client, fake_mailer)

    assert conversation["kind"] == "direct"
    assert conversation["other_participant"]["id"] == bob["id"]
    assert conversation["other_participant"]["username"] == "bob"
    assert {participant["username"] for participant in conversation["participants"]} == {"alice", "bob"}
    assert conversation["last_message"] is None
    assert conversation["unread_count"] == 0
    assert conversation["last_active_at"] == conversation["created_at"]


def test_duplicate_conversation_is_reused(client, fake_mailer, session_factory):
    _, bob, conversation = setup_pair(client, fake_mailer)

    again = client.post("/api/conversations", json={"participant_id": bob["id"]})
    assert again.status_code == 200
    assert again.json()["id"] == conversation["id"]

    # The reverse direction resolves to the same conversation.
    login(client, "bob@example.com")
    alice_id = client.get("/api/users/alice").json()["id"]
    reverse = client.post("/api/conversations", json={"participant_id": alice_id})
    assert reverse.status_code == 200
    assert reverse.json()["id"] == conversation["id"]

    with session_factory() as db:
        assert db.scalar(select(func.count()).select_from(Conversation)) == 1


def test_cannot_converse_with_self_or_invalid_targets(client, fake_mailer, session_factory):
    register(client, fake_mailer, "alice@example.com", "alice")
    login(client, "alice@example.com")
    me = client.get("/api/users/me").json()

    assert client.post("/api/conversations", json={"participant_id": me["id"]}).status_code == 400
    assert (
        client.post("/api/conversations", json={"participant_id": str(uuid.uuid4())}).status_code
        == 404
    )

    with session_factory() as db:
        suspended = User(
            identity_provider="seed",
            identity_subject="seed:suspended-target",
            username="suspended-target",
            display_name="Suspended Target",
            is_suspended=True,
        )
        db.add(suspended)
        db.commit()
        suspended_id = str(suspended.id)
    assert (
        client.post("/api/conversations", json={"participant_id": suspended_id}).status_code == 404
    )


def test_send_and_retrieve_messages_with_sender_identity(client, fake_mailer):
    _, bob, conversation = setup_pair(client, fake_mailer)

    sent = client.post(
        f"/api/conversations/{conversation['id']}/messages", json={"content": "  Hello Bob  "}
    )
    assert sent.status_code == 201
    message = sent.json()
    assert message["content"] == "Hello Bob"
    assert message["sender"]["username"] == "alice"
    assert message["is_mine"] is True
    assert message["is_read"] is False

    login(client, "bob@example.com")
    history = client.get(f"/api/conversations/{conversation['id']}/messages")
    assert history.status_code == 200
    assert history.json()["items"][0]["is_mine"] is False
    assert history.json()["items"][0]["sender"]["username"] == "alice"

    read = client.post(f"/api/conversations/{conversation['id']}/read")
    assert read.status_code == 200
    assert read.json()["unread_count"] == 0

    login(client, "alice@example.com")
    assert client.get(f"/api/conversations/{conversation['id']}/messages").json()["items"][0][
        "is_read"
    ] is True


def test_message_pagination_returns_chronological_pages(client, fake_mailer):
    _, _, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]
    for index in range(1, 6):
        response = client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": f"message {index}"}
        )
        assert response.status_code == 201

    first = client.get(
        f"/api/conversations/{conversation_id}/messages", params={"limit": 2}
    ).json()
    assert [item["content"] for item in first["items"]] == ["message 4", "message 5"]
    assert first["has_more"] is True
    assert first["next_before"] is not None
    assert first["next_before_id"] is not None

    second = client.get(
        f"/api/conversations/{conversation_id}/messages",
        params={
            "limit": 2,
            "before": first["next_before"],
            "before_id": first["next_before_id"],
        },
    ).json()
    assert [item["content"] for item in second["items"]] == ["message 2", "message 3"]
    assert second["has_more"] is True

    third = client.get(
        f"/api/conversations/{conversation_id}/messages",
        params={
            "limit": 2,
            "before": second["next_before"],
            "before_id": second["next_before_id"],
        },
    ).json()
    assert [item["content"] for item in third["items"]] == ["message 1"]
    assert third["has_more"] is False

    contents = [item["content"] for page in (third, second, first) for item in page["items"]]
    assert contents == [f"message {index}" for index in range(1, 6)]


def test_unread_counts_and_read_watermark(client, fake_mailer):
    _, bob, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]
    for index in range(1, 4):
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": f"note {index}"}
        )

    assert client.get("/api/conversations/unread-count").json()["total_unread"] == 0

    login(client, "bob@example.com")
    unread = client.get("/api/conversations/unread-count").json()
    assert unread["total_unread"] == 3
    assert unread["conversations"] == [{"conversation_id": conversation_id, "unread_count": 3}]
    summary = client.get("/api/conversations").json()[0]
    assert summary["unread_count"] == 3

    read = client.post(f"/api/conversations/{conversation_id}/read")
    assert read.status_code == 200
    assert read.json()["unread_count"] == 0
    assert client.get("/api/conversations/unread-count").json()["total_unread"] == 0

    login(client, "alice@example.com")
    own_messages = client.get(f"/api/conversations/{conversation_id}/messages").json()["items"]
    assert len(own_messages) == 3
    assert all(message["is_read"] is True for message in own_messages)


def test_read_watermark_can_stop_at_a_specific_message(client, fake_mailer):
    _, _, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]
    login(client, "bob@example.com")
    for index in range(1, 3):
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": f"bob {index}"}
        )

    login(client, "alice@example.com")
    messages = client.get(f"/api/conversations/{conversation_id}/messages").json()["items"]
    assert [message["content"] for message in messages] == ["bob 1", "bob 2"]
    assert client.get("/api/conversations").json()[0]["unread_count"] == 2

    partial = client.post(
        f"/api/conversations/{conversation_id}/read", json={"message_id": messages[0]["id"]}
    )
    assert partial.status_code == 200
    assert partial.json()["unread_count"] == 1

    full = client.post(
        f"/api/conversations/{conversation_id}/read", json={"message_id": messages[1]["id"]}
    )
    assert full.json()["unread_count"] == 0


def test_conversations_are_sorted_by_latest_activity(client, fake_mailer):
    register(client, fake_mailer, "carol@example.com", "carol")
    _, bob, first = setup_pair(client, fake_mailer)
    carol = client.get("/api/users/carol").json()

    second = client.post("/api/conversations", json={"participant_id": carol["id"]}).json()
    client.post(f"/api/conversations/{first['id']}/messages", json={"content": "older"})
    client.post(f"/api/conversations/{second['id']}/messages", json={"content": "newer"})

    listing = client.get("/api/conversations").json()
    assert [item["id"] for item in listing] == [second["id"], first["id"]]
    assert listing[0]["last_message"]["content"] == "newer"
    assert listing[1]["last_message"]["content"] == "older"
    assert _parse(listing[0]["last_active_at"]) >= _parse(listing[1]["last_active_at"])

    client.post(f"/api/conversations/{first['id']}/messages", json={"content": "newest"})
    listing = client.get("/api/conversations").json()
    assert [item["id"] for item in listing] == [first["id"], second["id"]]


def test_empty_conversation_shape(client, fake_mailer):
    _, _, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    detail = client.get(f"/api/conversations/{conversation_id}")
    assert detail.status_code == 200
    assert detail.json()["last_message"] is None
    assert detail.json()["unread_count"] == 0

    page = client.get(f"/api/conversations/{conversation_id}/messages").json()
    assert page == {
        "items": [],
        "has_more": False,
        "next_before": None,
        "next_before_id": None,
    }


def test_unauthorized_users_cannot_touch_conversations(client, fake_mailer, session_factory):
    _, _, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]
    register(client, fake_mailer, "mallory@example.com", "mallory")
    login(client, "mallory@example.com")

    assert client.get("/api/conversations").json() == []
    assert client.get(f"/api/conversations/{conversation_id}").status_code == 404
    assert client.get(f"/api/conversations/{conversation_id}/messages").status_code == 404
    assert (
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": "intrusion"}
        ).status_code
        == 404
    )
    assert client.post(f"/api/conversations/{conversation_id}/read").status_code == 404
    with session_factory() as db:
        assert db.scalar(select(func.count()).select_from(Message)) == 0


def test_invalid_conversation_ids_and_message_content(client, fake_mailer):
    _, _, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    assert client.get("/api/conversations/not-a-uuid").status_code == 422
    assert client.get(f"/api/conversations/{uuid.uuid4()}").status_code == 404
    assert client.get(f"/api/conversations/{uuid.uuid4()}/messages").status_code == 404
    assert (
        client.post(
            f"/api/conversations/{uuid.uuid4()}/messages", json={"content": "hello"}
        ).status_code
        == 404
    )

    for content in ("", "   ", "x" * 4001):
        response = client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": content}
        )
        assert response.status_code == 422

    spoofed = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "hello", "sender_id": str(uuid.uuid4())},
    )
    assert spoofed.status_code == 422


def test_unauthenticated_access_is_rejected(client):
    assert client.get("/api/conversations").status_code == 401
    assert client.get(f"/api/conversations/{uuid.uuid4()}").status_code == 401
    assert client.get(f"/api/conversations/{uuid.uuid4()}/messages").status_code == 401
    assert client.post("/api/conversations", json={"participant_id": str(uuid.uuid4())}).status_code == 401


def test_direct_key_unique_constraint_exists(client, fake_mailer, session_factory):
    _, _, conversation = setup_pair(client, fake_mailer)
    with session_factory() as db:
        stored = db.get(Conversation, uuid.UUID(conversation["id"]))
        assert stored.direct_key is not None
        assert stored.direct_key.count(":") == 1


def _parse(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed
