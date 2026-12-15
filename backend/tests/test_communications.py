from sqlalchemy import func, select

from app.models import Attachment, PushSubscription
from tests.test_conversations import login, register, setup_pair
from tests.test_profiles import png_bytes


def test_attachment_upload_send_download_permissions_and_delete(
    client, fake_mailer, upload_settings, session_factory
):
    alice, bob, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    upload = client.post(
        "/api/attachments",
        files={"file": ("photo.png", png_bytes(), "image/png")},
    )
    assert upload.status_code == 201, upload.text
    attachment = upload.json()
    assert attachment["kind"] == "image"
    assert attachment["url"] == f"/api/attachments/{attachment['id']}"

    # Pending attachments are only visible to their uploader.
    assert client.get(attachment["url"]).status_code == 200
    login(client, "bob@example.com")
    assert client.get(attachment["url"]).status_code == 404

    # A message can consist solely of an attachment.
    login(client, "alice@example.com")
    sent = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "", "attachment_ids": [attachment["id"]]},
    )
    assert sent.status_code == 201, sent.text
    assert sent.json()["attachments"][0]["id"] == attachment["id"]

    login(client, "bob@example.com")
    history = client.get(f"/api/conversations/{conversation_id}/messages").json()["items"]
    assert history[0]["attachments"][0]["filename"] == "photo.png"
    assert client.get(attachment["url"]).status_code == 200

    register(client, fake_mailer, "mallory@example.com", "mallory")
    login(client, "mallory@example.com")
    assert client.get(attachment["url"]).status_code == 404

    # A fresh pending upload can be deleted before sending.
    login(client, "alice@example.com")
    second = client.post(
        "/api/attachments", files={"file": ("note.txt", b"hello", "text/plain")}
    ).json()
    assert client.delete(f"/api/attachments/{second['id']}").status_code == 204
    assert client.get(f"/api/attachments/{second['id']}").status_code == 404


def test_attachment_type_validation(client, fake_mailer, upload_settings):
    register(client, fake_mailer, "alice@example.com", "alice")
    login(client, "alice@example.com")

    executable = client.post(
        "/api/attachments",
        files={"file": ("malware.exe", b"MZ fake", "application/octet-stream")},
    )
    assert executable.status_code == 415

    unsupported = client.post(
        "/api/attachments",
        files={"file": ("script.html", b"<script>", "text/html")},
    )
    assert unsupported.status_code == 415

    reel = client.post(
        "/api/attachments",
        files={"file": ("crew-reel.mp4", b"video content", "video/mp4")},
    )
    assert reel.status_code == 201, reel.text
    reel_attachment = reel.json()
    assert reel_attachment["kind"] == "file"
    assert reel_attachment["content_type"] == "video/mp4"
    download = client.get(reel_attachment["url"])
    assert download.status_code == 200
    assert download.headers["content-disposition"].startswith("inline;")


def test_replies_reactions_delete_forward_and_flags(client, fake_mailer):
    alice, bob, conversation = setup_pair(client, fake_mailer)
    conversation_id = conversation["id"]

    first = client.post(
        f"/api/conversations/{conversation_id}/messages", json={"content": "first"}
    ).json()
    reply = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "reply text", "reply_to_message_id": first["id"]},
    ).json()
    assert reply["reply_to"]["id"] == first["id"]
    assert reply["reply_to"]["content"] == "first"

    reacted = client.post(
        f"/api/conversations/{conversation_id}/messages/{first['id']}/reactions",
        json={"emoji": "👍"},
    ).json()
    assert reacted["reactions"] == [{"emoji": "👍", "count": 1, "reacted_by_me": True}]
    unreacted = client.delete(
        f"/api/conversations/{conversation_id}/messages/{first['id']}/reactions/👍"
    ).json()
    assert unreacted["reactions"] == []

    # The other participant cannot delete someone else's message.
    login(client, "bob@example.com")
    assert client.delete(
        f"/api/conversations/{conversation_id}/messages/{first['id']}"
    ).status_code == 403

    login(client, "alice@example.com")
    deleted = client.delete(
        f"/api/conversations/{conversation_id}/messages/{reply['id']}"
    ).json()
    assert deleted["is_deleted"] is True
    assert deleted["content"] == ""

    # Conversation-level flags and mark-unread.
    assert client.patch(
        f"/api/conversations/{conversation_id}/mute", json={"value": True}
    ).json()["is_muted"] is True
    assert client.patch(
        f"/api/conversations/{conversation_id}/pin", json={"value": True}
    ).json()["is_pinned"] is True
    login(client, "bob@example.com")
    client.post(f"/api/conversations/{conversation_id}/read")
    assert client.get("/api/conversations").json()[0]["unread_count"] == 0
    unread = client.post(f"/api/conversations/{conversation_id}/unread").json()
    assert unread["unread_count"] >= 1

    # Archive filtering.
    client.patch(f"/api/conversations/{conversation_id}/archive", json={"value": True})
    assert client.get("/api/conversations").json() == []
    archived = client.get("/api/conversations", params={"archived": True}).json()
    assert [item["id"] for item in archived] == [conversation_id]

    # Clear history is per-user; the other participant still sees it.
    login(client, "alice@example.com")
    client.post(f"/api/conversations/{conversation_id}/clear")
    assert client.get(f"/api/conversations/{conversation_id}/messages").json()["items"] == []
    login(client, "bob@example.com")
    assert len(client.get(f"/api/conversations/{conversation_id}/messages").json()["items"]) == 2


def test_forward_message_to_another_conversation(client, fake_mailer):
    register(client, fake_mailer, "carol@example.com", "carol")
    alice, bob, first = setup_pair(client, fake_mailer)
    carol_id = client.get("/api/users/carol").json()["id"]
    second = client.post("/api/conversations", json={"participant_id": carol_id}).json()

    source = client.post(
        f"/api/conversations/{first['id']}/messages", json={"content": "forward me"}
    ).json()
    forwarded = client.post(
        f"/api/conversations/{first['id']}/messages/{source['id']}/forward",
        json={"conversation_id": second["id"]},
    )
    assert forwarded.status_code == 201, forwarded.text
    assert forwarded.json()["is_forwarded"] is True
    assert forwarded.json()["conversation_id"] == second["id"]

    login(client, "carol@example.com")
    target = client.get(f"/api/conversations/{second['id']}/messages").json()["items"][0]
    assert target["content"] == "forward me"
    assert target["is_forwarded"] is True


def test_group_management_roles_and_leave(client, fake_mailer):
    for email, username in (
        ("alice@example.com", "alice"),
        ("bob@example.com", "bob"),
        ("carol@example.com", "carol"),
        ("dave@example.com", "dave"),
    ):
        register(client, fake_mailer, email, username)
    login(client, "alice@example.com")
    bob_id = client.get("/api/users/bob").json()["id"]
    carol_id = client.get("/api/users/carol").json()["id"]
    dave_id = client.get("/api/users/dave").json()["id"]

    group = client.post(
        "/api/conversations/group",
        json={"title": "Team", "participant_ids": [bob_id, carol_id]},
    ).json()
    group_id = group["id"]
    assert group["role"] == "admin"
    assert group["can_manage"] is True

    login(client, "bob@example.com")
    detail = client.get(f"/api/conversations/{group_id}").json()
    assert detail["role"] == "member"
    assert detail["can_manage"] is False
    assert client.patch(
        f"/api/conversations/{group_id}", json={"title": "Hacked"}
    ).status_code == 403

    login(client, "alice@example.com")
    renamed = client.patch(
        f"/api/conversations/{group_id}", json={"title": "Renamed Team"}
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Renamed Team"

    added = client.post(
        f"/api/conversations/{group_id}/participants", json={"user_ids": [dave_id]}
    ).json()
    assert len(added["participants"]) == 4

    removed = client.delete(
        f"/api/conversations/{group_id}/participants/{carol_id}"
    ).json()
    assert len(removed["participants"]) == 3
    login(client, "carol@example.com")
    assert client.get(f"/api/conversations/{group_id}").status_code == 404

    login(client, "bob@example.com")
    assert client.get(f"/api/conversations/{group_id}").status_code == 200
    left = client.post(f"/api/conversations/{group_id}/leave")
    assert left.status_code == 204
    assert client.get(f"/api/conversations/{group_id}").status_code == 404


def test_push_subscription_lifecycle(client, fake_mailer, session_factory):
    register(client, fake_mailer, "alice@example.com", "alice")
    login(client, "alex@example.com".replace("alex", "alice"))

    key = client.get("/api/push/public-key")
    assert key.status_code == 200
    assert key.json()["public_key"]

    subscribe = client.post(
        "/api/push/subscribe",
        json={
            "endpoint": "https://push.example/abc",
            "keys": {"p256dh": "p256dh-value", "auth": "auth-value"},
        },
    )
    assert subscribe.status_code == 204
    with session_factory() as db:
        assert db.scalar(select(func.count()).select_from(PushSubscription)) == 1

    assert client.request(
        "DELETE",
        "/api/push/subscribe",
        json={"endpoint": "https://push.example/abc"},
    ).status_code == 204
    with session_factory() as db:
        assert db.scalar(select(func.count()).select_from(PushSubscription)) == 0
