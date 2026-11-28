from __future__ import annotations

import uuid
from pathlib import Path
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth.passwords import hash_password, verify_password
from app.core.config import Settings
from app.models import (
    AuthIdentity,
    AuthSession,
    AuthToken,
    ProfileImage,
    PushSubscription,
    User,
    UserBlock,
)
from app.schemas.account import ChangePasswordRequest, DeleteAccountRequest, SecurityInfoResponse
from app.services.profile import avatars_root


def security_info(db: Session, user: User) -> SecurityInfoResponse:
    now = datetime.now(UTC)
    active_sessions = db.scalar(
        select(func.count())
        .select_from(AuthSession)
        .where(
            AuthSession.user_id == user.id,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now,
        )
    ) or 0
    google_linked = db.scalar(
        select(AuthIdentity.id).where(
            AuthIdentity.user_id == user.id,
            AuthIdentity.provider == "google",
        )
    ) is not None
    return SecurityInfoResponse(
        email=user.email,
        email_verified=user.email_verified,
        has_password=user.password_hash is not None,
        google_linked=google_linked,
        active_sessions=active_sessions,
        created_at=user.created_at,
    )


def change_password(db: Session, user: User, payload: ChangePasswordRequest) -> None:
    if user.password_hash is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account does not use a password",
        )
    if not verify_password(user.password_hash, payload.current_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different",
        )
    user.password_hash = hash_password(payload.new_password)
    # Invalidate every existing session; the route issues a fresh one.
    db.execute(
        delete(AuthSession).where(AuthSession.user_id == user.id)
    )
    db.commit()


def delete_account(
    db: Session, user: User, payload: DeleteAccountRequest, settings: Settings
) -> None:
    if payload.confirm_username.strip() != user.username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username confirmation does not match",
        )
    if user.password_hash is not None:
        if not payload.password or not verify_password(user.password_hash, payload.password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Password is incorrect",
            )

    image: ProfileImage | None = user.profile_image
    stored_key = image.storage_key if image is not None else None
    if image is not None:
        db.delete(image)

    # Anonymise the profile while retaining the user row so conversations and
    # message history remain intact.
    user.username = f"deleted-{uuid.uuid4().hex}"
    user.identity_provider = "deleted"
    user.identity_subject = f"deleted-{uuid.uuid4().hex}"
    user.display_name = "Deleted user"
    user.bio = None
    user.email = None
    user.email_verified = False
    user.email_verified_at = None
    user.password_hash = None
    user.profile_picture = None
    user.status = "Deleted"
    user.discoverable = False
    user.allow_new_conversations = False
    user.profile_visibility = "private"
    user.last_seen_at = None
    user.deleted_at = datetime.now(UTC)

    db.execute(delete(AuthIdentity).where(AuthIdentity.user_id == user.id))
    db.execute(delete(AuthToken).where(AuthToken.user_id == user.id))
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    db.execute(delete(PushSubscription).where(PushSubscription.user_id == user.id))
    db.execute(
        delete(UserBlock).where(
            (UserBlock.blocker_id == user.id) | (UserBlock.blocked_id == user.id)
        )
    )
    db.commit()

    if stored_key:
        (avatars_root(settings) / Path(stored_key).name).unlink(missing_ok=True)
