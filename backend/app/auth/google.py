from dataclasses import dataclass

from fastapi import HTTPException, status
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token

from app.core.config import Settings, get_settings


@dataclass(frozen=True)
class GoogleIdentity:
    subject: str
    email: str
    name: str
    picture: str | None


class GoogleTokenVerifier:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()

    def verify(self, credential: str) -> GoogleIdentity:
        if not self.settings.google_client_id:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google login is not configured")
        try:
            claims = id_token.verify_oauth2_token(
                credential,
                GoogleRequest(),
                audience=self.settings.google_client_id,
            )
        except (ValueError, GoogleAuthError) as exc:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google credential") from exc

        issuer = claims.get("iss")
        if issuer not in {"accounts.google.com", "https://accounts.google.com"}:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google credential")
        subject = claims.get("sub")
        email = claims.get("email")
        if not subject or not email or claims.get("email_verified") is not True:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Verified Google email is required")
        return GoogleIdentity(
            subject=str(subject),
            email=str(email).strip().casefold(),
            name=str(claims.get("name") or "Google user"),
            picture=claims.get("picture"),
        )

