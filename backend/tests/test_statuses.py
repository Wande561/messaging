from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select

from app.models import Attachment, StatusView, User
from tests.test_auth import register_verified_user
from tests.test_profiles import login


def _two_users(client_factory, fake_mailer):
    first = client_factory()
    second = client_factory()
    register_verified_user(first, fake_mailer, email="alpha-status@example.com", username="alpha-status")
    login(first, "alpha-status@example.com")
    register_verified_user(second, fake_mailer, email="beta-status@example.com", username="beta-status")
    login(second, "beta-status@example.com")
    first_id = first.get("/api/auth/me").json()["id"]
    second_id = second.get("/api/auth/me").json()["id"]
    return first, second, first_id, second_id


def test_status_feed_views_and_expiry(client_factory, fake_mailer, session_factory):
    creator, viewer, creator_id, viewer_id = _two_users(client_factory, fake_mailer)

    # No shared conversation yet: the feed is empty.
    assert viewer.get("/api/statuses").json() == []

    conversation = creator.post("/api/conversations", json={"participant_id": viewer_id})
    assert conversation.status_code in {200, 201}, conversation.text

    created = creator.post(
        "/api/statuses",
        json={"kind": "text", "text": "Golden hour in Muizenberg", "bg_color": "#153b2b"},
    )
    assert created.status_code == 201, created.text
    status_id = created.json()["id"]
    assert created.json()["kind"] == "text"
    assert created.json()["view_count"] == 0

    assert creator.post(f"/api/statuses/{status_id}/view").json()["view_count"] == 0
    # Older self-view rows do not inflate counts or appear in the viewer list.
    with session_factory() as db:
        db.add(StatusView(status_id=UUID(status_id), viewer_id=UUID(creator_id)))
        db.commit()
    assert creator.get("/api/statuses/mine").json()[0]["view_count"] == 0
    assert creator.get(f"/api/statuses/{status_id}/viewers").json() == []
    assert viewer.get(f"/api/statuses/{status_id}/viewers").status_code == 404

    feed = viewer.get("/api/statuses")
    assert feed.status_code == 200
    groups = feed.json()
    assert len(groups) == 1
    assert groups[0]["user_id"] == creator_id
    assert groups[0]["viewed_all"] is False
    assert groups[0]["statuses"][0]["text"] == "Golden hour in Muizenberg"

    viewed = viewer.post(f"/api/statuses/{status_id}/view")
    assert viewed.status_code == 200
    assert viewed.json()["viewed_by_me"] is True
    assert viewed.json()["view_count"] == 1

    viewers = creator.get(f"/api/statuses/{status_id}/viewers").json()
    assert [item["id"] for item in viewers] == [viewer_id]
    assert creator.put(
        "/api/statuses/settings",
        json={"audience": "only_share_with", "shared_with_user_ids": []},
    ).status_code == 200
    assert viewer.get("/api/statuses").json() == []
    assert viewer.post(f"/api/statuses/{status_id}/view").status_code == 404
    assert creator.get("/api/statuses/settings").json()["audience"] == "only_share_with"
    assert creator.put("/api/statuses/settings", json={"audience": "conversations"}).status_code == 200
    assert len(viewer.get("/api/statuses").json()) == 1

    # Viewing again does not double count.
    viewer.post(f"/api/statuses/{status_id}/view")
    mine = creator.get("/api/statuses/mine").json()
    assert mine[0]["view_count"] == 1

    # A photo status reuses a pending image attachment.
    with session_factory() as db:
        author = db.scalar(select(User).where(User.id == UUID(creator_id)))
        assert author is not None
        attachment = Attachment(
            uploader_id=author.id,
            storage_key=f"status-test/{uuid4().hex}.webp",
            original_filename="sunset.webp",
            content_type="image/webp",
            size_bytes=1234,
            kind="image",
        )
        db.add(attachment)
        db.commit()
        db.refresh(attachment)
        attachment_id = str(attachment.id)

    photo = creator.post(
        "/api/statuses",
        json={"kind": "photo", "attachment_id": attachment_id, "caption": "Last light"},
    )
    assert photo.status_code == 201, photo.text
    assert photo.json()["image_url"] == f"/api/attachments/{attachment_id}"
    assert photo.json()["caption"] == "Last light"

    # Expired statuses leave the feed.
    with session_factory() as db:
        from app.models import Status

        row = db.get(Status, UUID(status_id))
        assert row is not None
        row.expires_at = datetime.now(UTC) - timedelta(hours=1)
        db.commit()

    remaining = viewer.get("/api/statuses").json()
    remaining_ids = [item["id"] for group in remaining for item in group["statuses"]]
    assert status_id not in remaining_ids
    assert len(remaining_ids) == 1

    # Owners can delete their own status; others cannot see it afterwards.
    photo_id = photo.json()["id"]
    assert viewer.delete(f"/api/statuses/{photo_id}").status_code == 404
    assert creator.delete(f"/api/statuses/{photo_id}").status_code == 204
    assert creator.get("/api/statuses/mine").json() == []
