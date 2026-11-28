from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.auth.tokens import digest_secret
from app.models import AuthIdentity, AuthSession, AuthToken, User
from tests.conftest import token_from_url


PASSWORD = "correct horse battery staple"


def register_verified_user(client, mailer, email="person@example.com", username="person"):
    result = client.post("/api/auth/register", json={"email": email, "password": PASSWORD, "username": username})
    assert result.status_code == 202
    verification_token = token_from_url(mailer.verification_urls[-1][1])
    verification = client.post("/api/auth/verify-email", json={"token": verification_token})
    assert verification.status_code == 200
    return verification_token


def test_registration_hashes_password_and_sends_verification(client, fake_mailer, session_factory):
    response = client.post(
        "/api/auth/register",
        json={"email": "Person@example.com", "password": PASSWORD, "username": "person"},
    )

    assert response.status_code == 202
    assert response.json() == {"message": "If this address can be registered, verification instructions will be sent."}
    assert fake_mailer.verification_urls[0][0] == "person@example.com"
    with session_factory() as db:
        user = db.scalar(select(User).where(User.email == "person@example.com"))
        assert user is not None
        assert user.password_hash != PASSWORD
        assert user.password_hash.startswith("$argon2id$")
        stored_token = db.scalar(select(AuthToken).where(AuthToken.purpose == "verify_email"))
        assert stored_token is not None
        assert stored_token.token_hash != token_from_url(fake_mailer.verification_urls[0][1])


def test_email_verification_is_single_use(client, fake_mailer):
    response = client.post(
        "/api/auth/register",
        json={"email": "verify@example.com", "password": PASSWORD, "username": "verify-user"},
    )
    assert response.status_code == 202
    token = token_from_url(fake_mailer.verification_urls[-1][1])

    assert client.post("/api/auth/verify-email", json={"token": token}).status_code == 200
    assert client.post("/api/auth/verify-email", json={"token": token}).status_code == 400


def test_login_sets_secure_server_session_and_me_returns_user(client, fake_mailer, session_factory):
    register_verified_user(client, fake_mailer)
    response = client.post("/api/auth/login", json={"email": "person@example.com", "password": PASSWORD})

    assert response.status_code == 200
    assert response.json()["email"] == "person@example.com"
    cookie = response.cookies.get("engage_session")
    assert cookie and len(cookie) >= 40
    assert "httponly" in response.headers["set-cookie"].lower()
    with session_factory() as db:
        session = db.get(AuthSession, digest_secret(cookie))
        assert session is not None
        assert session.token_hash != cookie
    assert client.get("/api/auth/me").json()["username"] == "person"


def test_invalid_credentials_are_rejected(client, fake_mailer):
    register_verified_user(client, fake_mailer)
    response = client.post("/api/auth/login", json={"email": "person@example.com", "password": "wrong password"})

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_google_auth_verifies_provider_identity_and_creates_verified_account(client, fake_google):
    from app.auth.google import GoogleIdentity

    fake_google.identities["a-valid-google-credential-token"] = GoogleIdentity(
        subject="google-sub-123", email="google@example.com", name="Google Person", picture=None
    )
    response = client.post("/api/auth/google", json={"credential": "a-valid-google-credential-token"})

    assert response.status_code == 200
    assert response.json()["email_verified"] is True
    assert client.get("/api/auth/me").status_code == 200


def test_invalid_google_credential_is_rejected(client, fake_google):
    response = client.post("/api/auth/google", json={"credential": "a-not-known-google-credential"})
    assert response.status_code == 401


def test_matching_email_does_not_auto_link_google_but_explicit_link_does(
    client, fake_mailer, fake_google, session_factory
):
    from app.auth.google import GoogleIdentity

    register_verified_user(client, fake_mailer)
    fake_google.identities["same-email-google-credential"] = GoogleIdentity(
        subject="google-link-456", email="person@example.com", name="Person", picture=None
    )

    login_response = client.post("/api/auth/login", json={"email": "person@example.com", "password": PASSWORD})
    assert login_response.status_code == 200
    google_login = client.post("/api/auth/google", json={"credential": "same-email-google-credential"})
    assert google_login.status_code == 409
    with session_factory() as db:
        assert db.scalar(select(AuthIdentity).where(AuthIdentity.provider == "google")) is None

    linked = client.post("/api/auth/link/google", json={"credential": "same-email-google-credential"})
    assert linked.status_code == 200
    google_login = client.post("/api/auth/google", json={"credential": "same-email-google-credential"})
    assert google_login.status_code == 200
    assert google_login.json()["email"] == "person@example.com"


def test_linking_google_requires_authenticated_session(client, fake_google):
    response = client.post("/api/auth/link/google", json={"credential": "valid-google-credential-token"})
    assert response.status_code == 401


def test_expired_session_is_rejected(client, fake_mailer, session_factory):
    register_verified_user(client, fake_mailer)
    client.post("/api/auth/login", json={"email": "person@example.com", "password": PASSWORD})
    raw_cookie = client.cookies.get("engage_session")
    with session_factory() as db:
        session = db.get(AuthSession, digest_secret(raw_cookie))
        session.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()

    assert client.get("/api/auth/me").status_code == 401


def test_logout_invalidates_session(client, fake_mailer, session_factory):
    register_verified_user(client, fake_mailer)
    client.post("/api/auth/login", json={"email": "person@example.com", "password": PASSWORD})
    raw_cookie = client.cookies.get("engage_session")

    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    with session_factory() as db:
        session = db.get(AuthSession, digest_secret(raw_cookie))
        assert session.revoked_at is not None


def test_unauthorized_me_and_profile_access_is_rejected(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.patch("/api/auth/me/profile", json={"username": "updated-user", "status": "Ready"}).status_code == 401


def test_auth_rate_limit_is_applied_per_client(client):
    results = [
        client.post("/api/auth/login", json={"email": "missing@example.com", "password": PASSWORD})
        for _ in range(11)
    ]
    assert all(response.status_code == 401 for response in results[:10])
    assert results[10].status_code == 429


def test_password_reset_is_generic_single_use_and_revokes_sessions(client, fake_mailer):
    register_verified_user(client, fake_mailer)
    client.post("/api/auth/login", json={"email": "person@example.com", "password": PASSWORD})
    response = client.post("/api/auth/password-reset/request", json={"email": "person@example.com"})
    unknown = client.post("/api/auth/password-reset/request", json={"email": "missing@example.com"})
    assert response.status_code == unknown.status_code == 202
    assert response.json() == unknown.json()

    token = token_from_url(fake_mailer.reset_urls[-1][1])
    assert client.post("/api/auth/password-reset/confirm", json={"token": token, "password": "a brand new secure password"}).status_code == 200
    assert client.post("/api/auth/password-reset/confirm", json={"token": token, "password": "another secure password"}).status_code == 400
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"email": "person@example.com", "password": "a brand new secure password"}).status_code == 200

