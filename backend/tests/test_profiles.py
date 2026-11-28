from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image
from sqlalchemy import func, select

from app.core.config import get_settings
from app.main import app
from app.models import ProfileImage, User
from tests.test_auth import PASSWORD, register_verified_user


def login(client, email="person@example.com"):
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200
    return response


def create_user(db, username, *, display_name=None, bio=None, suspended=False, status="Available"):
    user = User(
        identity_provider="seed",
        identity_subject=f"seed:{username}",
        username=username,
        display_name=display_name or username,
        bio=bio,
        status=status,
        is_suspended=suspended,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def png_bytes(size=(64, 64), color=(30, 120, 200)):
    buffer = BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture
def upload_settings(tmp_path):
    settings = get_settings().model_copy(update={"upload_dir": str(tmp_path), "attachment_storage": "local", "r2_account_id": None, "r2_access_key_id": None, "r2_secret_access_key": None, "r2_bucket": None})
    app.dependency_overrides[get_settings] = lambda: settings
    yield settings
    app.dependency_overrides.pop(get_settings, None)


def test_profile_is_created_with_registration_defaults(client, fake_mailer):
    register_verified_user(client, fake_mailer, email="person@example.com", username="person")
    login(client)

    response = client.get("/api/users/me")

    assert response.status_code == 200
    body = response.json()
    assert body["username"] == "person"
    assert body["display_name"] == "person"
    assert body["bio"] is None
    assert body["email"] == "person@example.com"
    assert body["email_verified"] is True
    assert "password_hash" not in body
    assert body["avatar_url"] is None


def test_update_own_profile_persists_changes(client, fake_mailer):
    register_verified_user(client, fake_mailer)
    login(client)

    response = client.patch(
        "/api/users/me",
        json={
            "username": "renamed-person",
            "display_name": "Renamed Person",
            "bio": "Building Engage.",
            "status": "Available",
        },
    )

    assert response.status_code == 200
    assert response.json()["username"] == "renamed-person"
    assert response.json()["display_name"] == "Renamed Person"
    assert response.json()["bio"] == "Building Engage."
    assert client.get("/api/users/me").json()["username"] == "renamed-person"


def test_username_uniqueness_is_case_insensitive(client, fake_mailer, session_factory):
    register_verified_user(client, fake_mailer, email="person@example.com", username="person")
    with session_factory() as db:
        create_user(db, "TakenName")
    login(client)

    conflict = client.patch("/api/users/me", json={"username": "takENname"})
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "Username is unavailable"

    same = client.patch("/api/users/me", json={"username": "person"})
    assert same.status_code == 200


def test_public_profile_never_exposes_private_fields(client, fake_mailer, session_factory):
    register_verified_user(client, fake_mailer, email="person@example.com", username="person")
    with session_factory() as db:
        other = create_user(db, "other-person", display_name="Other Person", bio="Hello")
        other_username = other.username
    login(client)

    response = client.get(f"/api/users/{other_username}")

    assert response.status_code == 200
    assert set(response.json()) == {
        "id",
        "username",
        "display_name",
        "bio",
        "status",
        "avatar_url",
        "created_at",
        "is_blocked",
        "can_message",
        "is_online",
        "last_seen_at",
    }
    serialized = response.text
    assert "other-person@example.com" not in serialized
    assert "password" not in serialized
    assert "session" not in serialized


def test_profile_modification_requires_session_and_ignores_supplied_identity(
    client, fake_mailer, session_factory
):
    register_verified_user(client, fake_mailer, email="person@example.com", username="person")
    with session_factory() as db:
        other = create_user(db, "victim", display_name="Victim")
        victim_id = str(other.id)

    assert client.patch("/api/users/me", json={"display_name": "No Session"}).status_code == 401
    assert client.put("/api/users/me/avatar").status_code == 401

    login(client)
    spoofed = client.patch(
        "/api/users/me",
        json={"display_name": "Spoofed", "id": victim_id, "user_id": victim_id},
    )
    assert spoofed.status_code == 422

    with session_factory() as db:
        victim = db.scalar(select(User).where(User.username == "victim"))
        assert victim.display_name == "Victim"


def test_avatar_upload_validates_type_and_size(client, fake_mailer, upload_settings):
    register_verified_user(client, fake_mailer, email="person@example.com", username="person")
    login(client)

    text_upload = client.put(
        "/api/users/me/avatar", files={"file": ("notes.txt", b"not an image", "text/plain")}
    )
    assert text_upload.status_code == 415

    oversized = b"\x89PNG\r\n\x1a\n" + b"0" * (5 * 1024 * 1024 + 1)
    too_big = client.put("/api/users/me/avatar", files={"file": ("big.png", oversized, "image/png")})
    assert too_big.status_code == 413

    corrupt = b"\x89PNG\r\n\x1a\nnot-really-a-png"
    invalid = client.put("/api/users/me/avatar", files={"file": ("fake.png", corrupt, "image/png")})
    assert invalid.status_code == 415


def test_avatar_upload_stores_safe_file_and_metadata(client, fake_mailer, upload_settings, session_factory):
    register_verified_user(client, fake_mailer, email="person@example.com", username="person")
    login(client)

    response = client.put(
        "/api/users/me/avatar",
        files={"file": ("../../My Photo.png", png_bytes(), "image/png")},
    )

    assert response.status_code == 200
    assert response.json()["avatar_url"] == "/api/users/person/avatar"

    with session_factory() as db:
        user = db.scalar(select(User).where(User.username == "person"))
        image = db.scalar(select(ProfileImage).where(ProfileImage.user_id == user.id))
        assert image is not None
        assert image.content_type == "image/webp"
        assert image.storage_key.startswith("avatars/")
        assert image.storage_key.endswith(".webp")
        assert "My Photo" not in image.storage_key
        assert image.width <= 1024 and image.height <= 1024
        assert len(image.checksum) == 64
        stored_key = image.storage_key
        assert (Path(upload_settings.upload_dir) / stored_key).is_file()
        old_path = Path(upload_settings.upload_dir) / stored_key

    served = client.get("/api/users/person/avatar")
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/webp"
    assert served.content.startswith(b"RIFF")

    replacement = client.put(
        "/api/users/me/avatar",
        files={"file": ("second.png", png_bytes((32, 32), (200, 20, 20)), "image/png")},
    )
    assert replacement.status_code == 200

    with session_factory() as db:
        user = db.scalar(select(User).where(User.username == "person"))
        images = db.scalars(select(ProfileImage).where(ProfileImage.user_id == user.id)).all()
        assert len(images) == 1
        assert images[0].storage_key != stored_key
    assert not old_path.exists()


def test_search_matches_username_and_display_name_case_insensitively(
    client, fake_mailer, session_factory
):
    register_verified_user(client, fake_mailer, email="person@example.com", username="searcher")
    with session_factory() as db:
        create_user(db, "Alice", display_name="Alice Cooper")
        create_user(db, "wonder", display_name="Wonder Woman")
        create_user(db, "hidden", display_name="Wonder Ghost", suspended=True)
    login(client, "person@example.com")

    by_username = client.get("/api/users/search", params={"q": "ALI"})
    assert by_username.status_code == 200
    assert [item["username"] for item in by_username.json()["items"]] == ["Alice"]

    by_display_name = client.get("/api/users/search", params={"q": "wonder"})
    assert [item["username"] for item in by_display_name.json()["items"]] == ["wonder"]
    assert by_display_name.json()["total"] == 1


def test_search_excludes_self_and_suspended_users_and_paginates(
    client, fake_mailer, session_factory
):
    register_verified_user(client, fake_mailer, email="person@example.com", username="alpha-self")
    with session_factory() as db:
        for index in range(1, 6):
            create_user(db, f"alpha{index}", suspended=index == 3)
    login(client, "person@example.com")

    first = client.get("/api/users/search", params={"q": "alpha", "page": 1, "page_size": 2})
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["total"] == 4
    assert first_body["page"] == 1
    assert first_body["page_size"] == 2
    assert first_body["has_more"] is True
    assert all(item["username"] != "alpha-self" for item in first_body["items"])
    assert all(item["username"] != "alpha3" for item in first_body["items"])

    second = client.get("/api/users/search", params={"q": "alpha", "page": 2, "page_size": 2})
    second_body = second.json()
    assert second_body["has_more"] is False
    seen = [item["username"] for item in first_body["items"] + second_body["items"]]
    assert len(seen) == len(set(seen)) == 4
    assert "alpha3" not in seen


def test_search_suggestions_are_prefix_based_and_exclude_self(
    client, fake_mailer, session_factory
):
    register_verified_user(client, fake_mailer, email="person@example.com", username="jo")
    with session_factory() as db:
        create_user(db, "john")
        create_user(db, "johnny")
        create_user(db, "mjohn")
        create_user(db, "suspended-john", suspended=True)
    login(client, "person@example.com")

    response = client.get("/api/users/suggestions", params={"q": "jo"})

    assert response.status_code == 200
    assert [item["username"] for item in response.json()["items"]] == ["john", "johnny"]


def test_suspended_profiles_are_hidden(client, fake_mailer, session_factory):
    register_verified_user(client, fake_mailer, email="person@example.com", username="person")
    with session_factory() as db:
        create_user(db, "suspended-user", suspended=True)
    login(client)

    assert client.get("/api/users/suspended-user").status_code == 404
    assert client.get("/api/users/suspended-user/avatar").status_code == 404


def test_profile_update_validates_field_lengths(client, fake_mailer):
    register_verified_user(client, fake_mailer)
    login(client)

    too_long = client.patch("/api/users/me", json={"display_name": "x" * 81})
    assert too_long.status_code == 422

    blank = client.patch("/api/users/me", json={"display_name": "   "})
    assert blank.status_code == 422


def test_unauthenticated_search_is_rejected(client):
    assert client.get("/api/users/search", params={"q": "anyone"}).status_code == 401
    assert client.get("/api/users/suggestions", params={"q": "anyone"}).status_code == 401
