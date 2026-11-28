import pytest
from fastapi import HTTPException

from app.auth.google import GoogleTokenVerifier
from app.core.config import Settings


def test_google_verifier_checks_expected_audience_and_verified_email(monkeypatch):
    seen = {}

    def fake_verify(token, request, audience):
        seen["token"] = token
        seen["audience"] = audience
        return {
            "iss": "https://accounts.google.com",
            "sub": "google-user-id",
            "email": "person@example.com",
            "email_verified": True,
            "name": "Person",
        }

    monkeypatch.setattr("app.auth.google.id_token.verify_oauth2_token", fake_verify)
    verifier = GoogleTokenVerifier(Settings(google_client_id="public-client-id"))
    identity = verifier.verify("signed-google-id-token")

    assert seen == {"token": "signed-google-id-token", "audience": "public-client-id"}
    assert identity.subject == "google-user-id"
    assert identity.email == "person@example.com"


def test_google_verifier_rejects_unverified_email(monkeypatch):
    monkeypatch.setattr(
        "app.auth.google.id_token.verify_oauth2_token",
        lambda token, request, audience: {
            "iss": "accounts.google.com",
            "sub": "google-user-id",
            "email": "person@example.com",
            "email_verified": False,
        },
    )
    verifier = GoogleTokenVerifier(Settings(google_client_id="public-client-id"))

    with pytest.raises(HTTPException) as error:
        verifier.verify("signed-google-id-token")
    assert error.value.status_code == 401

