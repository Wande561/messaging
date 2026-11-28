from __future__ import annotations

import os
import uuid
from datetime import UTC, datetime
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models import ProfileImage, User, UserBlock
from app.schemas.profile import (
    BlockedUserResponse,
    PrivacySettingsResponse,
    PrivacySettingsUpdate,
    PrivateProfileResponse,
    ProfileUpdateRequest,
    PublicProfileResponse,
    UserSearchResponse,
    UserSearchResult,
    UserSuggestion,
    UserSuggestionResponse,
)
from app.services.images import ImageValidationError, process_avatar

SUSPENDED_DETAIL = "Profile not found"


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def get_active_user_by_username(db: Session, username: str) -> User | None:
    return db.scalar(
        select(User).where(
            func.lower(User.username) == username.strip().lower(),
            User.is_suspended.is_(False),
            User.deleted_at.is_(None),
        )
    )


def has_blocked(db: Session, blocker_id, blocked_id) -> bool:
    return db.scalar(
        select(UserBlock.blocker_id).where(
            UserBlock.blocker_id == blocker_id,
            UserBlock.blocked_id == blocked_id,
        )
    ) is not None


def blocked_between(db: Session, first_id, second_id) -> bool:
    return db.scalar(
        select(UserBlock.blocker_id).where(
            or_(
                (UserBlock.blocker_id == first_id) & (UserBlock.blocked_id == second_id),
                (UserBlock.blocker_id == second_id) & (UserBlock.blocked_id == first_id),
            )
        )
    ) is not None


def can_start_conversation(db: Session, viewer: User, target: User) -> bool:
    if viewer.id == target.id or target.deleted_at is not None or target.is_suspended:
        return False
    if not target.allow_new_conversations:
        return False
    return not blocked_between(db, viewer.id, target.id)


def public_profile(
    db: Session,
    user: User,
    viewer: User | None,
    online_ids: set | None = None,
) -> PublicProfileResponse:
    # Explicit allow-list: email, password hash, verification state and session
    # data must never reach a public response.
    is_blocked = viewer is not None and has_blocked(db, viewer.id, user.id)
    blocked = viewer is not None and blocked_between(db, viewer.id, user.id)
    is_self = viewer is not None and viewer.id == user.id
    visible_online = bool(online_ids and user.id in online_ids) and (is_self or user.show_online_status)
    visible_last_seen = user.last_seen_at if (is_self or user.show_last_seen) else None
    if blocked:
        visible_online = False
        visible_last_seen = None
    return PublicProfileResponse(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        bio=user.bio,
        status=user.status,
        avatar_url=user.avatar_url,
        created_at=user.created_at,
        is_blocked=is_blocked,
        can_message=viewer is not None and can_start_conversation(db, viewer, user),
        is_online=visible_online,
        last_seen_at=visible_last_seen,
    )


def private_profile(db: Session, user: User) -> PrivateProfileResponse:
    return PrivateProfileResponse(
        **public_profile(db, user, user).model_dump(),
        email=user.email,
        email_verified=user.email_verified,
        discoverable=user.discoverable,
        profile_visibility=user.profile_visibility,
        allow_new_conversations=user.allow_new_conversations,
        show_online_status=user.show_online_status,
        show_last_seen=user.show_last_seen,
    )


def search_result(user: User) -> UserSearchResult:
    return UserSearchResult(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        bio=user.bio,
        status=user.status,
        avatar_url=user.avatar_url,
    )


def update_profile(db: Session, user: User, payload: ProfileUpdateRequest) -> User:
    if payload.username is not None and payload.username != user.username:
        conflict = db.scalar(
            select(User.id).where(
                func.lower(User.username) == payload.username.lower(),
                User.id != user.id,
            )
        )
        if conflict is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username is unavailable")
        user.username = payload.username

    if payload.display_name is not None:
        user.display_name = payload.display_name
    if payload.bio is not None:
        user.bio = payload.bio or None
    if payload.status is not None:
        user.status = payload.status or "Available"

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username is unavailable") from exc
    db.refresh(user)
    return user


def search_users(db: Session, viewer: User, query: str, page: int, page_size: int) -> UserSearchResponse:
    pattern = f"%{_escape_like(query.strip())}%"
    blocked_by_me = select(UserBlock.blocked_id).where(UserBlock.blocker_id == viewer.id)
    blocked_me = select(UserBlock.blocker_id).where(UserBlock.blocked_id == viewer.id)
    filters = (
        or_(
            User.username.ilike(pattern, escape="\\"),
            User.display_name.ilike(pattern, escape="\\"),
        ),
        User.id != viewer.id,
        User.is_suspended.is_(False),
        User.deleted_at.is_(None),
        User.discoverable.is_(True),
        ~User.id.in_(blocked_by_me),
        ~User.id.in_(blocked_me),
    )
    total = db.scalar(select(func.count()).select_from(User).where(*filters)) or 0
    users = db.scalars(
        select(User)
        .where(*filters)
        .order_by(func.lower(User.username))
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return UserSearchResponse(
        items=[search_result(user) for user in users],
        total=total,
        page=page,
        page_size=page_size,
        has_more=page * page_size < total,
    )


def suggest_users(db: Session, viewer: User, query: str, limit: int = 8) -> UserSuggestionResponse:
    pattern = f"{_escape_like(query.strip())}%"
    blocked_by_me = select(UserBlock.blocked_id).where(UserBlock.blocker_id == viewer.id)
    blocked_me = select(UserBlock.blocker_id).where(UserBlock.blocked_id == viewer.id)
    users = db.scalars(
        select(User)
        .where(
            or_(
                User.username.ilike(pattern, escape="\\"),
                User.display_name.ilike(pattern, escape="\\"),
            ),
            User.id != viewer.id,
            User.is_suspended.is_(False),
            User.deleted_at.is_(None),
            User.discoverable.is_(True),
            ~User.id.in_(blocked_by_me),
            ~User.id.in_(blocked_me),
        )
        .order_by(func.lower(User.username))
        .limit(limit)
    ).all()
    return UserSuggestionResponse(
        items=[
            UserSuggestion(username=user.username, display_name=user.display_name, avatar_url=user.avatar_url)
            for user in users
        ]
    )


def avatars_root(settings: Settings) -> Path:
    return (Path(settings.upload_dir).resolve() / "avatars")


def avatar_file(user: User, settings: Settings) -> Path | None:
    if user.profile_image is None:
        return None
    root = avatars_root(settings)
    candidate = (root / Path(user.profile_image.storage_key).name).resolve()
    if root not in candidate.parents:
        return None
    return candidate if candidate.is_file() else None


def _safe_original_filename(filename: str | None) -> str | None:
    if not filename:
        return None
    name = Path(filename).name
    cleaned = "".join(char for char in name if char.isprintable()).strip()
    return cleaned[:255] or None


def save_avatar(db: Session, user: User, upload: UploadFile, settings: Settings) -> User:
    raw = upload.file.read(settings.max_avatar_bytes + 1)
    try:
        processed = process_avatar(
            raw,
            max_bytes=settings.max_avatar_bytes,
            max_dimension=settings.avatar_max_dimension,
        )
    except ImageValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    # Never derive the stored name from user input.
    stored_name = f"{uuid.uuid4().hex}.webp"
    relative_key = f"avatars/{stored_name}"
    root = avatars_root(settings)
    root.mkdir(parents=True, exist_ok=True)
    target = root / stored_name
    temporary = root / f".{stored_name}.tmp"
    previous = user.profile_image.storage_key if user.profile_image is not None else None

    try:
        temporary.write_bytes(processed.data)
        os.replace(temporary, target)

        image = user.profile_image
        if image is None:
            image = ProfileImage(user_id=user.id, storage_key=relative_key, size_bytes=0)
            user.profile_image = image
        image.storage_key = relative_key
        image.content_type = processed.content_type
        image.size_bytes = len(processed.data)
        image.width = processed.width
        image.height = processed.height
        image.checksum = processed.checksum
        image.original_filename = _safe_original_filename(upload.filename)
        db.add(image)
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        temporary.unlink(missing_ok=True)
        target.unlink(missing_ok=True)
        raise

    if previous and previous != relative_key:
        (avatars_root(settings) / Path(previous).name).unlink(missing_ok=True)
    return user


def remove_avatar(db: Session, user: User, settings: Settings) -> User:
    image = user.profile_image
    stored_key = image.storage_key if image is not None else None
    if image is not None:
        db.delete(image)
    user.profile_picture = None
    db.commit()
    if stored_key:
        (avatars_root(settings) / Path(stored_key).name).unlink(missing_ok=True)
    db.refresh(user)
    return user


def privacy_settings(user: User) -> PrivacySettingsResponse:
    return PrivacySettingsResponse(
        discoverable=user.discoverable,
        profile_visibility=user.profile_visibility,
        allow_new_conversations=user.allow_new_conversations,
        show_online_status=user.show_online_status,
        show_last_seen=user.show_last_seen,
    )


def update_privacy_settings(
    db: Session, user: User, payload: PrivacySettingsUpdate
) -> PrivacySettingsResponse:
    if payload.discoverable is not None:
        user.discoverable = payload.discoverable
    if payload.profile_visibility is not None:
        user.profile_visibility = payload.profile_visibility
    if payload.allow_new_conversations is not None:
        user.allow_new_conversations = payload.allow_new_conversations
    if payload.show_online_status is not None:
        user.show_online_status = payload.show_online_status
    if payload.show_last_seen is not None:
        user.show_last_seen = payload.show_last_seen
    db.commit()
    db.refresh(user)
    return privacy_settings(user)


def blocked_users(db: Session, user: User) -> list[BlockedUserResponse]:
    rows = db.execute(
        select(UserBlock, User)
        .join(User, User.id == UserBlock.blocked_id)
        .where(UserBlock.blocker_id == user.id)
        .order_by(UserBlock.created_at.desc())
    ).all()
    return [
        BlockedUserResponse(
            id=blocked.id,
            username=blocked.username,
            display_name=blocked.display_name,
            avatar_url=blocked.avatar_url,
            blocked_at=block.created_at,
        )
        for block, blocked in rows
    ]


def block_user(db: Session, user: User, target_id) -> tuple[BlockedUserResponse, bool]:
    if target_id == user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot block yourself")
    target = db.scalar(select(User).where(User.id == target_id, User.deleted_at.is_(None)))
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    existing = db.get(UserBlock, (user.id, target.id))
    if existing is not None:
        return (
            BlockedUserResponse(
                id=target.id,
                username=target.username,
                display_name=target.display_name,
                avatar_url=target.avatar_url,
                blocked_at=existing.created_at,
            ),
            False,
        )
    block = UserBlock(blocker_id=user.id, blocked_id=target.id)
    db.add(block)
    try:
        db.commit()
        db.refresh(block)
    except IntegrityError:
        db.rollback()
        block = db.get(UserBlock, (user.id, target.id))
        if block is None:
            raise
    return (
        BlockedUserResponse(
            id=target.id,
            username=target.username,
            display_name=target.display_name,
            avatar_url=target.avatar_url,
            blocked_at=block.created_at,
        ),
        True,
    )


def unblock_user(db: Session, user: User, target_id) -> None:
    block = db.get(UserBlock, (user.id, target_id))
    if block is not None:
        db.delete(block)
        db.commit()


def can_view_profile(user: User, viewer: User | None) -> bool:
    if user.deleted_at is not None or user.is_suspended:
        return False
    if user.profile_visibility == "private":
        return viewer is not None and viewer.id == user.id
    if user.profile_visibility == "registered":
        return viewer is not None
    return True


def touch_last_seen(db: Session, user_id) -> datetime:
    user = db.get(User, user_id)
    if user is None:
        return datetime.now(UTC)
    user.last_seen_at = datetime.now(UTC)
    db.commit()
    return user.last_seen_at
