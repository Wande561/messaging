import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select

from app.auth.tokens import digest_secret
from app.models import AuthIdentity, AuthSession, Message, User, UserBlock
from tests.test_auth import PASSWORD
from tests.test_conversations import login, register, setup_pair


def _profile_id(client, username):
    return client.get(f"/api/users/{username}").json()["id"]


def test_privacy_settings_are_enforced(client, fake_mailer, client_factory):
    register(client, fake_mailer, "alice@example.com", "alice")
    register(client, fake_mailer, "bob@example.com", "bob")
    login(client, "alice@example.com")

    settings = client.get("/api/users/me/settings").json()
    assert settings == {
        "discoverable": True,
        "profile_visibility": "registered",
        "allow_new_conversations": True,
        "show_online_status": True,
        "show_last_seen": True,
    }

    # Discoverability removes the profile from other users' search.
    assert client.patch(
        "/api/users/me/settings", json={"discoverable": False}
    ).json()["discoverable"] is False
    login(client, "bob@example.com")
    assert client.get("/api/users/search", params={"q": "alice"}).json()["total"] == 0

    # Registered-only profiles reject anonymous viewers but allow signed-in ones.
    login(client, "alice@example.com")
    client.patch("/api/users/me/settings", json={"discoverable": True, "profile_visibility": "registered"})
    anonymous = client_factory()
    anonymous.cookies.clear()
    assert anonymous.get("/api/users/alice").status_code == 401
    assert client.get("/api/users/alice").status_code == 200

    # Private profiles are visible only to their owner.
    client.patch("/api/users/me/settings", json={"profile_visibility": "private"})
    login(client, "bob@example.com")
    assert client.get("/api/users/alice").status_code == 404
    login(client, "alice@example.com")
    assert client.get("/api/users/alice").status_code == 200

    # Public profiles allow anonymous viewing.
    client.patch("/api/users/me/settings", json={"profile_visibility": "everyone"})
    anonymous.cookies.clear()
    assert anonymous.get("/api/users/alice").status_code == 200

    # "Who can initiate a conversation" is enforced on conversation creation.
    login(client, "alice@example.com")
    client.patch("/api/users/me/settings", json={"allow_new_conversations": False})
    login(client, "bob@example.com")
    alice_id = _profile_id(client, "alice")
    blocked_create = client.post("/api/conversations", json={"participant_id": alice_id})
    assert blocked_create.status_code == 403
    assert "not accepting" in blocked_create.json()["detail"]


def test_profile_picture_can_be_removed(client, fake_mailer, upload_settings):
    from tests.test_profiles import png_bytes

    register(client, fake_mailer, "alice@example.com", "alice")
    login(client, "alice@example.com")

    uploaded = client.put(
        "/api/users/me/avatar", files={"file": ("a.png", png_bytes(), "image/png")}
    )
    assert uploaded.json()["avatar_url"] == "/api/users/alice/avatar"
    assert client.get("/api/users/alice/avatar").status_code == 200

    removed = client.delete("/api/users/me/avatar")
    assert removed.status_code == 200
    assert removed.json()["avatar_url"] is None
    assert client.get("/api/users/alice/avatar").status_code == 404

    # Uploading again after removal works.
    assert client.put(
        "/api/users/me/avatar", files={"file": ("b.png", png_bytes(), "image/png")}
    ).status_code == 200


def test_password_change_rotates_sessions(client, fake_mailer, client_factory, session_factory):
    register(client, fake_mailer, "alice@example.com", "alice")
    login(client, "alice@example.com")
    old_cookie = client.cookies.get("engage_session")

    wrong = client.post(
        "/api/auth/change-password",
        json={"current_password": "wrong password", "new_password": "another secure password"},
    )
    assert wrong.status_code == 401

    weak = client.post(
        "/api/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "short"},
    )
    assert weak.status_code == 422

    changed = client.post(
        "/api/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "a brand new secure password"},
    )
    assert changed.status_code == 200
    assert client.get("/api/auth/me").status_code == 200

    # The pre-change cookie no longer authenticates.
    stale = client_factory()
    assert (
        stale.get(
            "/api/auth/me", headers={"cookie": f"engage_session={old_cookie}"}
        ).status_code
        == 401
    )

    with session_factory() as db:
        user = db.scalar(select(User).where(User.username == "alice"))
        assert (
            db.scalar(
                select(func.count())
                .select_from(AuthSession)
                .where(
                    AuthSession.user_id == user.id,
                    AuthSession.revoked_at.is_(None),
                )
            )
            == 1
        )

    login_response = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "a brand new secure password"},
    )
    assert login_response.status_code == 200
    assert client.post(
        "/api/auth/login", json={"email": "alice@example.com", "password": PASSWORD}
    ).status_code == 401


def test_blocking_preserves_history_and_stops_messages(
    client, fake_mailer, session_factory
):
    alice, bob, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]
    client.post(f"/api/conversations/{conversation_id}/messages", json={"content": "before block"})

    blocked = client.post("/api/users/me/blocked", json={"user_id": bob["id"]})
    assert blocked.status_code == 201
    assert blocked.json()["id"] == bob["id"]

    listed = client.get("/api/users/me/blocked").json()
    assert [item["id"] for item in listed] == [bob["id"]]

    detail = client.get(f"/api/conversations/{conversation_id}").json()
    assert detail["can_send"] is False
    assert detail["blocked_by_me"] is True
    assert detail["blocked_me"] is False
    assert detail["last_message"]["content"] == "before block"
    assert len(client.get(f"/api/conversations/{conversation_id}/messages").json()["items"]) == 1

    assert (
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": "blocked send"}
        ).status_code
        == 403
    )

    login(client, "bob@example.com")
    reverse = client.get(f"/api/conversations/{conversation_id}").json()
    assert reverse["can_send"] is False
    assert reverse["blocked_me"] is True
    assert (
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": "reply blocked"}
        ).status_code
        == 403
    )
    assert (
        client.post("/api/conversations", json={"participant_id": alice["id"]}).status_code
        == 403
    )
    assert client.get("/api/users/search", params={"q": "alice"}).json()["total"] == 0

    login(client, "alice@example.com")
    assert client.get("/api/users/search", params={"q": "bob"}).json()["total"] == 0
    assert client.post("/api/users/me/blocked", json={"user_id": alice["id"]}).status_code == 400
    assert (
        client.post("/api/users/me/blocked", json={"user_id": str(uuid.uuid4())}).status_code
        == 404
    )

    unblocked = client.delete(f"/api/users/me/blocked/{bob['id']}")
    assert unblocked.status_code == 200
    assert client.get("/api/users/me/blocked").json() == []
    assert (
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": "after unblock"}
        ).status_code
        == 201
    )
    with session_factory() as db:
        assert db.scalar(select(func.count()).select_from(Message)) == 2


def test_blocked_user_cannot_send_over_websocket(client_factory, fake_mailer):
    client = client_factory()
    register(client, fake_mailer, "alice@example.com", "alice")
    register(client, fake_mailer, "bob@example.com", "bob")
    alice = login(client, "alice@example.com")
    bob_id = client.get("/api/users/bob").json()["id"]
    conversation = client.post("/api/conversations", json={"participant_id": bob_id}).json()
    client.post("/api/users/me/blocked", json={"user_id": bob_id})

    login(client, "bob@example.com")
    token = client.cookies.get("engage_session")
    with client.websocket_connect(
        "/api/ws", headers={"cookie": f"engage_session={token}"}
    ) as socket:
        assert socket.receive_json()["type"] == "connection.established"
        socket.send_json(
            {
                "type": "message.send",
                "conversation_id": conversation["id"],
                "content": "should not pass",
                "client_message_id": "blocked-ws",
            }
        )
        for _ in range(10):
            event = socket.receive_json()
            if event["type"] == "message.delivery_failed":
                assert event["code"] == "forbidden"
                break
        else:
            raise AssertionError("delivery failure was not reported")


def test_account_deletion_safeguards_and_soft_delete(
    client, fake_mailer, client_factory, session_factory
):
    alice, bob, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]
    client.post(f"/api/conversations/{conversation_id}/messages", json={"content": "keep me"})

    assert (
        client.request(
            "DELETE",
            "/api/users/me",
            json={"confirm_username": "wrong", "confirmation": "DELETE", "password": PASSWORD},
        ).status_code
        == 400
    )
    assert (
        client.request(
            "DELETE",
            "/api/users/me",
            json={
                "confirm_username": "alice",
                "confirmation": "DELETE",
                "password": "wrong password",
            },
        ).status_code
        == 401
    )
    assert (
        client.request(
            "DELETE",
            "/api/users/me",
            json={"confirm_username": "alice", "confirmation": "delete", "password": PASSWORD},
        ).status_code
        == 422
    )

    deleted = client.request(
        "DELETE",
        "/api/users/me",
        json={"confirm_username": "alice", "confirmation": "DELETE", "password": PASSWORD},
    )
    assert deleted.status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert client.post(
        "/api/auth/login", json={"email": "alice@example.com", "password": PASSWORD}
    ).status_code == 401
    assert client.get("/api/users/alice").status_code == 404

    login(client, "bob@example.com")
    assert client.get("/api/users/search", params={"q": "alice"}).json()["total"] == 0
    detail = client.get(f"/api/conversations/{conversation_id}").json()
    assert detail["last_message"]["content"] == "keep me"
    assert detail["can_send"] is False
    assert (
        client.post(
            f"/api/conversations/{conversation_id}/messages", json={"content": "still there?"}
        ).status_code
        == 403
    )
    history = client.get(f"/api/conversations/{conversation_id}/messages").json()["items"]
    assert len(history) == 1
    assert history[0]["sender"]["display_name"] == "Deleted user"

    with session_factory() as db:
        user = db.get(User, uuid.UUID(alice["id"]))
        assert user.deleted_at is not None
        assert user.email is None
        assert user.username.startswith("deleted-")
        assert user.password_hash is None
        assert db.scalar(
            select(func.count()).select_from(AuthSession).where(AuthSession.user_id == user.id)
        ) == 0
        assert db.scalar(
            select(func.count()).select_from(AuthIdentity).where(AuthIdentity.user_id == user.id)
        ) == 0
        assert db.scalar(select(func.count()).select_from(Message)) == 1


def test_security_info_and_unauthorized_account_operations(client, fake_mailer):
    assert client.get("/api/users/me/security").status_code == 401
    assert client.get("/api/users/me/settings").status_code == 401
    assert client.get("/api/users/me/blocked").status_code == 401
    assert client.delete("/api/users/me/avatar").status_code == 401
    assert client.post(
        "/api/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "another secure password"},
    ).status_code == 401

    register(client, fake_mailer, "alice@example.com", "alice")
    login(client, "alice@example.com")
    info = client.get("/api/users/me/security").json()
    assert info["has_password"] is True
    assert info["google_linked"] is False
    assert info["active_sessions"] == 1
    assert info["email_verified"] is True
