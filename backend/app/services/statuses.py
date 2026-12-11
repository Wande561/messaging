from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status as http_status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Attachment,
    ConversationParticipant,
    Status,
    StatusAudienceContact,
    StatusView,
    User,
    UserBlock,
)
from app.schemas.status import (
    StatusCreateRequest,
    StatusGroupResponse,
    StatusResponse,
    StatusSettings,
)

STATUS_BG_COLORS = ("#153b2b", "#b15f3f", "#1f4d4a", "#121513", "#d6a53c", "#2456e6")
STATUS_TTL = timedelta(hours=24)
NOT_FOUND = "Status not found"


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def conversation_contact_ids(db: Session, user_id: UUID) -> set[UUID]:
    rows = db.execute(
        select(ConversationParticipant.conversation_id).where(
            ConversationParticipant.user_id == user_id
        )
    ).scalars().all()
    if not rows:
        return set()
    others = set(
        db.execute(
            select(ConversationParticipant.user_id)
            .join(User, User.id == ConversationParticipant.user_id)
            .where(
                ConversationParticipant.conversation_id.in_(rows),
                ConversationParticipant.user_id != user_id,
                User.deleted_at.is_(None),
                User.is_suspended.is_(False),
            )
        ).scalars().all()
    )
    blocked = set(
        db.execute(
            select(UserBlock.blocked_id).where(UserBlock.blocker_id == user_id)
        ).scalars().all()
    ) | set(
        db.execute(
            select(UserBlock.blocker_id).where(UserBlock.blocked_id == user_id)
        ).scalars().all()
    )
    return others - blocked


def audience_ids(db: Session, user_id: UUID) -> set[UUID]:
    contacts = conversation_contact_ids(db, user_id)
    user = db.get(User, user_id)
    if user is None or not contacts:
        return set()
    rules = db.execute(
        select(StatusAudienceContact.contact_id).where(
            StatusAudienceContact.owner_id == user_id,
            StatusAudienceContact.audience == user.status_audience,
        )
    ).scalars().all()
    selected = set(rules)
    if user.status_audience == "exclude":
        return contacts - selected
    if user.status_audience == "only_share_with":
        return contacts & selected
    return contacts


def shares_conversation(db: Session, first_id: UUID, second_id: UUID) -> bool:
    return second_id in conversation_contact_ids(db, first_id)


def can_view_status(db: Session, viewer_id: UUID, item: Status) -> bool:
    if item.user_id == viewer_id:
        return True
    if _utc(item.expires_at) <= datetime.now(UTC):
        return False
    author = db.get(User, item.user_id)
    return author is not None and viewer_id in audience_ids(db, item.user_id)


def _view_count(db: Session, status_id: UUID) -> int:
    return int(
        db.scalar(
            select(func.count()).select_from(StatusView).join(Status, Status.id == StatusView.status_id).where(StatusView.status_id == status_id, StatusView.viewer_id != Status.user_id)
        )
        or 0
    )


def _viewed_by_me(db: Session, status_id: UUID, viewer_id: UUID) -> bool:
    return (
        db.get(StatusView, (status_id, viewer_id)) is not None
    )


def status_response(db: Session, item: Status, viewer_id: UUID) -> StatusResponse:
    author = db.get(User, item.user_id)
    return StatusResponse(
        id=item.id,
        user_id=item.user_id,
        username=author.username if author else "someone",
        display_name=author.display_name if author else "Someone",
        avatar_url=author.avatar_url if author else None,
        kind=item.kind,
        image_url=f"/api/attachments/{item.attachment_id}" if item.attachment_id else None,
        caption=item.caption,
        text=item.text,
        bg_color=item.bg_color,
        created_at=item.created_at,
        expires_at=item.expires_at,
        viewed_by_me=_viewed_by_me(db, item.id, viewer_id),
        view_count=_view_count(db, item.id),
    )


def _active_statuses(db: Session, user_ids: list[UUID]) -> list[Status]:
    if not user_ids:
        return []
    now = datetime.now(UTC)
    return list(
        db.scalars(
            select(Status)
            .where(Status.user_id.in_(user_ids), Status.expires_at > now)
            .order_by(Status.created_at.asc())
        ).all()
    )


def feed(db: Session, viewer_id: UUID) -> list[StatusGroupResponse]:
    audience = conversation_contact_ids(db, viewer_id)
    items = _active_statuses(db, sorted(audience, key=str))
    grouped: dict[UUID, list[Status]] = {}
    visibility_by_author: dict[UUID, set[UUID]] = {}
    for item in items:
        author = db.get(User, item.user_id)
        if item.user_id not in visibility_by_author:
            visibility_by_author[item.user_id] = audience_ids(db, item.user_id)
        if author is not None and viewer_id in visibility_by_author[item.user_id]:
            grouped.setdefault(item.user_id, []).append(item)
    # Order groups by their most recent status, newest first.
    ordered_users = sorted(
        grouped.items(), key=lambda pair: _utc(pair[1][-1].created_at), reverse=True
    )
    groups: list[StatusGroupResponse] = []
    for user_id, user_items in ordered_users:
        author = db.get(User, user_id)
        responses = [status_response(db, item, viewer_id) for item in user_items]
        groups.append(
            StatusGroupResponse(
                user_id=user_id,
                username=author.username if author else "someone",
                display_name=author.display_name if author else "Someone",
                avatar_url=author.avatar_url if author else None,
                viewed_all=all(response.viewed_by_me for response in responses),
                statuses=responses,
            )
        )
    return groups


def status_settings(db: Session, user: User) -> StatusSettings:
    rules = db.execute(
        select(StatusAudienceContact.contact_id, StatusAudienceContact.audience).where(
            StatusAudienceContact.owner_id == user.id
        )
    ).all()
    return StatusSettings(
        audience=(
            user.status_audience
            if user.status_audience in {"conversations", "exclude", "only_share_with"}
            else "conversations"
        ),
        excluded_user_ids=[contact_id for contact_id, audience in rules if audience == "exclude"],
        shared_with_user_ids=[
            contact_id for contact_id, audience in rules if audience == "only_share_with"
        ],
    )


def update_status_settings(
    db: Session, user: User, settings: StatusSettings
) -> StatusSettings:
    contacts = conversation_contact_ids(db, user.id)
    excluded = set(settings.excluded_user_ids)
    shared = set(settings.shared_with_user_ids)
    if not excluded.issubset(contacts) or not shared.issubset(contacts):
        raise HTTPException(
            status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Status audience can only include people you share a conversation with",
        )

    db.execute(
        StatusAudienceContact.__table__.delete().where(
            StatusAudienceContact.owner_id == user.id
        )
    )
    user.status_audience = settings.audience
    db.add_all(
        [
            StatusAudienceContact(owner_id=user.id, contact_id=contact_id, audience="exclude")
            for contact_id in excluded
        ]
        + [
            StatusAudienceContact(
                owner_id=user.id,
                contact_id=contact_id,
                audience="only_share_with",
            )
            for contact_id in shared
        ]
    )
    db.commit()
    return status_settings(db, user)


def my_statuses(db: Session, user_id: UUID) -> list[StatusResponse]:
    items = _active_statuses(db, [user_id])
    items.sort(key=lambda item: _utc(item.created_at), reverse=True)
    return [status_response(db, item, user_id) for item in items]


def create_status(db: Session, user: User, payload: StatusCreateRequest) -> StatusResponse:
    caption = (payload.caption or "").strip() or None
    text = (payload.text or "").strip() or None
    attachment_id: UUID | None = None

    if payload.kind == "photo":
        if payload.attachment_id is None:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST, detail="Upload a photo first"
            )
        attachment = db.get(Attachment, payload.attachment_id)
        if (
            attachment is None
            or attachment.uploader_id != user.id
            or attachment.message_id is not None
            or attachment.kind != "image"
        ):
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST, detail="That photo is not available"
            )
        attachment_id = attachment.id
    else:
        if not text:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST, detail="Write something for your status"
            )

    bg_color = payload.bg_color if payload.bg_color in STATUS_BG_COLORS else STATUS_BG_COLORS[0]
    item = Status(
        user_id=user.id,
        kind=payload.kind,
        attachment_id=attachment_id,
        caption=caption if payload.kind == "photo" else None,
        text=text if payload.kind == "text" else None,
        bg_color=bg_color,
        expires_at=datetime.now(UTC) + STATUS_TTL,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return status_response(db, item, user.id)


def _get_visible(db: Session, viewer_id: UUID, status_id: UUID) -> Status:
    item = db.get(Status, status_id)
    if item is None or not can_view_status(db, viewer_id, item):
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    return item


def mark_viewed(db: Session, viewer_id: UUID, status_id: UUID) -> StatusResponse:
    item = _get_visible(db, viewer_id, status_id)
    if item.user_id != viewer_id and db.get(StatusView, (status_id, viewer_id)) is None:
        db.add(StatusView(status_id=status_id, viewer_id=viewer_id))
        db.commit()
    return status_response(db, item, viewer_id)


def delete_status(db: Session, user_id: UUID, status_id: UUID) -> None:
    item = db.get(Status, status_id)
    if item is None or item.user_id != user_id:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    db.delete(item)
    db.commit()


def status_viewers(db: Session, user_id: UUID, status_id: UUID) -> list[dict]:
    item = db.get(Status, status_id)
    if item is None or item.user_id != user_id or _utc(item.expires_at) <= datetime.now(UTC):
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    rows = db.execute(
        select(User, StatusView.viewed_at)
        .join(StatusView, StatusView.viewer_id == User.id)
        .where(StatusView.status_id == status_id, StatusView.viewer_id != user_id, User.deleted_at.is_(None))
        .order_by(StatusView.viewed_at.desc())
    ).all()
    return [{"id": user.id, "username": user.username, "display_name": user.display_name,
             "avatar_url": user.avatar_url, "viewed_at": viewed_at} for user, viewed_at in rows]
