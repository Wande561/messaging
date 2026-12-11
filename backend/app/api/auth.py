import logging
import re
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import (
    clear_session_cookie,
    create_session,
    enforce_rate_limit,
    get_current_user,
    require_same_origin,
    utcnow,
)
from app.auth.email import EmailDeliveryError, SMTPEmailSender
from app.auth.google import GoogleIdentity, GoogleTokenVerifier
from app.auth.passwords import hash_password, password_hasher, verify_password
from app.auth.tokens import digest_secret, new_secret
from app.core.config import Settings, get_settings
from app.realtime import manager
from app.db.session import get_db
from app.models import AuthIdentity, AuthSession, AuthToken, User
from app.services.account import change_password
from app.schemas.account import ChangePasswordRequest
from app.schemas.auth import (
    EmailTokenRequest,
    GoogleLoginRequest,
    LinkGoogleRequest,
    LoginRequest,
    MessageResponse,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserResponse,
)


logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/api/auth",
    tags=["authentication"],
    dependencies=[Depends(require_same_origin)],
)
GENERIC_RESET_MESSAGE = "If an account matches that address, password reset instructions will be sent."
GENERIC_REGISTER_MESSAGE = "If this address can be registered, verification instructions will be sent."


def get_email_sender() -> SMTPEmailSender:
    return SMTPEmailSender()


def get_google_verifier() -> GoogleTokenVerifier:
    return GoogleTokenVerifier()


def normalize_email(email: str) -> str:
    return email.strip().casefold()


def _new_username(db: Session, suggested: str) -> str:
    root = re.sub(r"[^a-zA-Z0-9_-]+", "-", suggested).strip("-_ ").lower()[:52] or "user"
    candidate = root
    if db.scalar(select(User.id).where(User.username == candidate)) is not None:
        candidate = f"{root[:53]}-{secrets.token_hex(3)}"
    return candidate[:64]


def _make_token(db: Session, user: User, purpose: str, ttl: timedelta) -> str:
    now = utcnow()
    db.query(AuthToken).filter(
        AuthToken.user_id == user.id,
        AuthToken.purpose == purpose,
        AuthToken.used_at.is_(None),
    ).update({AuthToken.used_at: now}, synchronize_session=False)
    raw_token = new_secret()
    db.add(
        AuthToken(
            token_hash=digest_secret(raw_token),
            user_id=user.id,
            purpose=purpose,
            expires_at=now + ttl,
        )
    )
    return raw_token


def _send_verification_email(sender: SMTPEmailSender, email: str, token: str, settings: Settings) -> None:
    url = f"{settings.frontend_base_url.rstrip('/')}/verify-email?token={token}"
    try:
        sender.send_verification(email, url)
    except EmailDeliveryError:
        logger.warning("auth email delivery failed (verification)")


def _issue_session(db: Session, user: User, response: Response, settings: Settings) -> None:
    create_session(db, user, response, settings)


def _expired(expires_at: datetime) -> bool:
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    return expires_at <= utcnow()


def _consume_token(db: Session, raw_token: str, purpose: str) -> AuthToken | None:
    token_hash = digest_secret(raw_token)
    token = db.scalar(
        select(AuthToken).where(
            AuthToken.token_hash == token_hash,
            AuthToken.purpose == purpose,
            AuthToken.used_at.is_(None),
        )
    )
    if token is None or _expired(token.expires_at):
        return None
    consumed_at = utcnow()
    result = db.execute(
        update(AuthToken)
        .where(AuthToken.token_hash == token_hash, AuthToken.purpose == purpose, AuthToken.used_at.is_(None))
        .values(used_at=consumed_at)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        return None
    token.used_at = consumed_at
    return token


@router.post("/register", response_model=MessageResponse, status_code=status.HTTP_202_ACCEPTED)
def register(
    payload: RegisterRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    sender: SMTPEmailSender = Depends(get_email_sender),
) -> MessageResponse:
    email = normalize_email(str(payload.email))
    enforce_rate_limit(db, request, "register", settings, email)

    user = db.scalar(select(User).where(User.email == email))
    if user is not None:
        if not user.email_verified:
            token = _make_token(db, user, "verify_email", timedelta(minutes=settings.verification_token_ttl_minutes))
            db.commit()
            background_tasks.add_task(_send_verification_email, sender, email, token, settings)
        return MessageResponse(message=GENERIC_REGISTER_MESSAGE)

    if db.scalar(select(User.id).where(User.username == payload.username)) is not None:
        raise HTTPException(status_code=409, detail="Username is unavailable")

    user = User(
        identity_provider="email",
        identity_subject=email,
        username=payload.username,
        display_name=payload.username,
        email=email,
        password_hash=hash_password(payload.password),
        email_verified=False,
        status="Available",
    )
    db.add(user)
    db.flush()
    db.add(AuthIdentity(user_id=user.id, provider="email", subject=email))
    token = _make_token(db, user, "verify_email", timedelta(minutes=settings.verification_token_ttl_minutes))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        # A simultaneous duplicate registration receives the same enumeration-safe response.
        if db.scalar(select(User.id).where(User.email == email)) is not None:
            return MessageResponse(message=GENERIC_REGISTER_MESSAGE)
        raise HTTPException(status_code=409, detail="Username is unavailable")

    background_tasks.add_task(_send_verification_email, sender, email, token, settings)
    return MessageResponse(message=GENERIC_REGISTER_MESSAGE)


@router.post("/login", response_model=UserResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    email = normalize_email(str(payload.email))
    enforce_rate_limit(db, request, "login", settings, email)
    user = db.scalar(select(User).where(User.email == email))
    if (
        user is None
        or user.deleted_at is not None
        or user.password_hash is None
        or not verify_password(user.password_hash, payload.password)
    ):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if user.is_suspended:
        raise HTTPException(status_code=403, detail="This account is suspended")
    if not user.email_verified:
        raise HTTPException(status_code=403, detail="Verify your email before signing in")
    if password_hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        db.commit()
    _issue_session(db, user, response, settings)
    return user


@router.get("/dev-login")
def dev_login(
    token: str = "",
    next: str = "/dashboard",
    account: str = "mawande",
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    """One-click local login. Disabled unless explicitly configured outside production."""
    if (
        settings.environment.casefold() in {"production", "prod"}
        or not settings.dev_login_token
        or not secrets.compare_digest(token, settings.dev_login_token)
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    username = re.sub(r"[^a-z0-9_]", "", account.strip().lower())[:30] or "mawande"
    is_default = username == "mawande"
    email = "mawande@gmail.com" if is_default else f"{username}@example.com"
    display_name = "Mawande" if is_default else username.replace("_", " ").title()

    user = db.scalar(select(User).where(User.username == username))
    if user is None:
        user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            identity_provider="local",
            identity_subject=f"local:{username}",
            username=_new_username(db, username),
            display_name=display_name,
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            email_verified=True,
            email_verified_at=utcnow(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    if not user.email_verified:
        user.email_verified = True
        user.email_verified_at = utcnow()
        db.commit()

    destination = next if next.startswith("/") and not next.startswith("//") else "/dashboard"
    response = RedirectResponse(url=destination, status_code=status.HTTP_302_FOUND)
    create_session(db, user, response, settings)
    return response


@router.post("/google", response_model=UserResponse)
def google_login(
    payload: GoogleLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    verifier: GoogleTokenVerifier = Depends(get_google_verifier),
) -> User:
    enforce_rate_limit(db, request, "google_login", settings)
    google = verifier.verify(payload.credential)
    identity = db.scalar(
        select(AuthIdentity).where(AuthIdentity.provider == "google", AuthIdentity.subject == google.subject)
    )
    if identity is not None:
        if identity.user.deleted_at is not None:
            raise HTTPException(status_code=401, detail="Invalid Google account")
        _issue_session(db, identity.user, response, settings)
        return identity.user

    email = normalize_email(google.email)
    existing_user = db.scalar(select(User).where(User.email == email))
    if existing_user is not None:
        # Never merge or attach identities based only on matching email.
        raise HTTPException(
            status_code=409,
            detail="Sign in to your existing account and link Google from account settings",
        )

    username = _new_username(db, google.name)
    user = User(
        identity_provider="google",
        identity_subject=google.subject,
        username=username,
        display_name=(google.name or "").strip()[:80] or username,
        email=email,
        email_verified=True,
        email_verified_at=utcnow(),
        profile_picture=google.picture,
        status="Available",
    )
    db.add(user)
    db.flush()
    db.add(AuthIdentity(user_id=user.id, provider="google", subject=google.subject))
    try:
        _issue_session(db, user, response, settings)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Unable to create account; please retry") from exc
    return user


@router.post("/link/google", response_model=MessageResponse)
def link_google(
    payload: LinkGoogleRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    verifier: GoogleTokenVerifier = Depends(get_google_verifier),
) -> MessageResponse:
    enforce_rate_limit(db, request, "link_google", settings, str(user.id))
    google = verifier.verify(payload.credential)
    existing = db.scalar(
        select(AuthIdentity).where(AuthIdentity.provider == "google", AuthIdentity.subject == google.subject)
    )
    if existing is not None:
        if existing.user_id == user.id:
            return MessageResponse(message="Google account is already linked")
        raise HTTPException(status_code=409, detail="Google account is linked to another Engage account")
    db.add(AuthIdentity(user_id=user.id, provider="google", subject=google.subject))
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Google account could not be linked") from exc
    return MessageResponse(message="Google account linked")


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(
    payload: EmailTokenRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    enforce_rate_limit(db, request, "verify_email", settings)
    token = _consume_token(db, payload.token, "verify_email")
    if token is None:
        raise HTTPException(status_code=400, detail="Verification link is invalid or expired")
    user = db.get(User, token.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="Verification link is invalid or expired")
    user.email_verified = True
    user.email_verified_at = utcnow()
    db.commit()
    return MessageResponse(message="Email verified. You can now sign in.")


@router.post("/password-reset/request", response_model=MessageResponse, status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(
    payload: PasswordResetRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    sender: SMTPEmailSender = Depends(get_email_sender),
) -> MessageResponse:
    email = normalize_email(str(payload.email))
    enforce_rate_limit(db, request, "password_reset", settings, email)
    user = db.scalar(select(User).where(User.email == email))
    if user is not None and user.password_hash is not None and user.email_verified:
        token = _make_token(
            db,
            user,
            "password_reset",
            timedelta(minutes=settings.password_reset_token_ttl_minutes),
        )
        db.commit()
        url = f"{settings.frontend_base_url.rstrip('/')}/reset-password?token={token}"
        background_tasks.add_task(_send_password_reset_email, sender, email, url)
    return MessageResponse(message=GENERIC_RESET_MESSAGE)


def _send_password_reset_email(sender: SMTPEmailSender, email: str, url: str) -> None:
    try:
        sender.send_password_reset(email, url)
    except EmailDeliveryError:
        logger.warning("auth email delivery failed (password reset)")


@router.post("/password-reset/confirm", response_model=MessageResponse)
def confirm_password_reset(
    payload: PasswordResetConfirmRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    enforce_rate_limit(db, request, "password_reset_confirm", settings)
    token = _consume_token(db, payload.token, "password_reset")
    if token is None:
        raise HTTPException(status_code=400, detail="Reset link is invalid or expired")
    user = db.get(User, token.user_id)
    if user is None or user.password_hash is None:
        raise HTTPException(status_code=400, detail="Reset link is invalid or expired")
    user.password_hash = hash_password(payload.password)
    db.query(AuthSession).filter(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None)).update(
        {AuthSession.revoked_at: utcnow()}, synchronize_session=False
    )
    db.commit()
    return MessageResponse(message="Password updated. Sign in with your new password.")


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> User:
    return user


@router.patch("/me/profile", response_model=UserResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> User:
    existing = db.scalar(
        select(User.id).where(
            func.lower(User.username) == payload.username.lower(),
            User.id != user.id,
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Username is unavailable")
    user.username = payload.username
    user.status = payload.status or "Available"
    db.commit()
    db.refresh(user)
    return user


@router.post("/change-password", response_model=MessageResponse)
def change_my_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    enforce_rate_limit(db, request, "change_password", settings, str(user.id))
    change_password(db, user, payload)
    # Issue a fresh session after all old sessions were invalidated.
    _issue_session(db, user, response, settings)
    background_tasks.add_task(manager.close_user, user.id)
    return MessageResponse(message="Password updated. Other sessions were signed out.")


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    raw_token = request.cookies.get(settings.session_cookie_name)
    if raw_token:
        session_record = db.get(AuthSession, digest_secret(raw_token))
        if session_record is not None and session_record.revoked_at is None:
            session_record.revoked_at = utcnow()
            db.commit()
    clear_session_cookie(response, settings)
    return MessageResponse(message="Signed out")

