from datetime import UTC, datetime, timedelta
import hashlib

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth.tokens import digest_secret
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models import AuthRateLimitEvent, AuthSession, User


def utcnow() -> datetime:
    return datetime.now(UTC)


def set_session_cookie(response: Response, raw_token: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        httponly=True,
        secure=settings.environment.casefold() in {"production", "prod"} or settings.session_cookie_samesite == "none",
        samesite=settings.session_cookie_samesite,
        max_age=settings.session_ttl_hours * 3600,
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.environment.casefold() in {"production", "prod"} or settings.session_cookie_samesite == "none",
        samesite=settings.session_cookie_samesite,
        path="/",
    )


def create_session(db: Session, user: User, response: Response, settings: Settings) -> None:
    import secrets

    raw_token = secrets.token_urlsafe(32)
    now = utcnow()
    db.add(
        AuthSession(
            token_hash=digest_secret(raw_token),
            user_id=user.id,
            expires_at=now + timedelta(hours=settings.session_ttl_hours),
        )
    )
    db.commit()
    set_session_cookie(response, raw_token, settings)


def get_current_user(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    session_record = db.scalar(
        select(AuthSession).where(
            AuthSession.token_hash == digest_secret(raw_token),
            AuthSession.revoked_at.is_(None),
        )
    )
    if session_record is None:
        clear_session_cookie(response, settings)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    expires_at = session_record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= utcnow():
        session_record.revoked_at = utcnow()
        db.commit()
        clear_session_cookie(response, settings)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")
    if session_record.user.deleted_at is not None:
        clear_session_cookie(response, settings)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return session_record.user


def get_optional_user(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User | None:
    """Resolve a session when present, without requiring authentication."""
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        return None
    session_record = db.scalar(
        select(AuthSession).where(
            AuthSession.token_hash == digest_secret(raw_token),
            AuthSession.revoked_at.is_(None),
        )
    )
    if session_record is None:
        return None
    expires_at = session_record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= utcnow() or session_record.user.deleted_at is not None:
        return None
    return session_record.user


def enforce_rate_limit(
    db: Session,
    request: Request,
    endpoint: str,
    settings: Settings,
    subject: str = "",
) -> None:
    now = utcnow()
    window_start = now - timedelta(seconds=settings.auth_rate_limit_window_seconds)
    ip = request.client.host if request.client else "unknown"
    scope_hashes = {
        hashlib.sha256(f"{endpoint}:ip:{ip}".encode()).hexdigest(),
        hashlib.sha256(f"{endpoint}:subject:{ip}:{subject.casefold()}".encode()).hexdigest(),
    }

    db.execute(delete(AuthRateLimitEvent).where(AuthRateLimitEvent.created_at < now - timedelta(days=1)))
    counts = db.execute(
        select(AuthRateLimitEvent.scope_hash, func.count())
        .where(
            AuthRateLimitEvent.scope_hash.in_(scope_hashes),
            AuthRateLimitEvent.created_at >= window_start,
        )
        .group_by(AuthRateLimitEvent.scope_hash)
    ).all()
    count = max((item[1] for item in counts), default=0)
    db.add_all(AuthRateLimitEvent(scope_hash=value) for value in scope_hashes)
    db.commit()
    if count >= settings.auth_rate_limit_requests:
        raise HTTPException(status_code=429, detail="Too many authentication attempts. Try again later.")


def require_same_origin(request: Request, settings: Settings = Depends(get_settings)) -> None:
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") not in {value.rstrip("/") for value in settings.frontend_origins}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Request origin is not allowed")

