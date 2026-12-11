from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth.dependencies import utcnow
from app.models import ContactNickname, Conversation, ConversationParticipant, Message, User, UserBlock
from app.services.attachments import attachment_summary, pending_attachments
from app.services.profile import blocked_between
from app.schemas.conversation import (
    ConversationDetail,
    ConversationSummary,
    MarkReadResponse,
    MessagePage,
    MessageRecoveryPage,
    MessageSummary,
    ParticipantSummary,
    ReactionSummary,
    ReplyPreview,
    UnreadConversation,
    UnreadCountResponse,
)

NOT_FOUND = "Conversation not found"


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def _reached(watermark: datetime | None, created_at: datetime) -> bool:
    return watermark is not None and _utc(watermark) >= _utc(created_at)


def direct_key(first: UUID, second: UUID) -> str:
    low, high = sorted((str(first), str(second)))
    return f"{low}:{high}"


def participant_summary(
    user: User,
    online_ids: set[UUID] | None = None,
    viewer_id: UUID | None = None,
    nickname: str | None = None,
) -> ParticipantSummary:
    is_self = viewer_id is not None and viewer_id == user.id
    visible_online = bool(online_ids and user.id in online_ids) and (
        is_self or user.show_online_status
    )
    visible_last_seen = user.last_seen_at if (is_self or user.show_last_seen) else None
    return ParticipantSummary(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        nickname=nickname,
        avatar_url=user.avatar_url,
        status=user.status,
        is_online=visible_online,
        is_deleted=user.deleted_at is not None,
        last_seen_at=visible_last_seen,
    )


def _contact_nicknames(
    db: Session, owner_id: UUID, contact_ids: list[UUID] | set[UUID]
) -> dict[UUID, str]:
    ids = set(contact_ids) - {owner_id}
    if not ids:
        return {}
    return {
        contact_id: nickname
        for contact_id, nickname in db.execute(
            select(ContactNickname.contact_id, ContactNickname.nickname).where(
                ContactNickname.owner_id == owner_id,
                ContactNickname.contact_id.in_(ids),
            )
        ).all()
    }


def _conversation_nicknames(db: Session, owner_id: UUID, conversation_id: UUID) -> dict[UUID, str]:
    contact_ids = db.scalars(
        select(ConversationParticipant.user_id).where(
            ConversationParticipant.conversation_id == conversation_id,
            ConversationParticipant.user_id != owner_id,
        )
    ).all()
    return _contact_nicknames(db, owner_id, contact_ids)


def _membership(db: Session, conversation_id: UUID, user_id: UUID) -> ConversationParticipant | None:
    return db.scalar(
        select(ConversationParticipant).where(
            ConversationParticipant.conversation_id == conversation_id,
            ConversationParticipant.user_id == user_id,
        )
    )


def get_conversation_for_user(
    db: Session, conversation_id: UUID, user_id: UUID
) -> tuple[Conversation, ConversationParticipant]:
    row = db.execute(
        select(Conversation, ConversationParticipant)
        .join(
            ConversationParticipant,
            ConversationParticipant.conversation_id == Conversation.id,
        )
        .where(
            Conversation.id == conversation_id,
            ConversationParticipant.user_id == user_id,
        )
    ).first()
    if row is None:
        # A non-member must not learn whether the conversation exists.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    return row[0], row[1]


def create_or_get_direct_conversation(
    db: Session, current_user: User, participant_id: UUID
) -> tuple[Conversation, bool]:
    if participant_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot start a conversation with yourself")

    other = db.scalar(
        select(User).where(
            User.id == participant_id,
            User.is_suspended.is_(False),
            User.deleted_at.is_(None),
        )
    )
    if other is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if blocked_between(db, current_user.id, other.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unable to start a conversation with this user",
        )
    if not other.allow_new_conversations:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This user is not accepting new conversations",
        )

    key = direct_key(current_user.id, other.id)
    existing = db.scalar(select(Conversation).where(Conversation.direct_key == key))
    if existing is not None:
        return existing, False

    conversation = Conversation(kind="direct", direct_key=key)
    db.add(conversation)
    try:
        db.flush()
        db.add_all(
            [
                ConversationParticipant(conversation_id=conversation.id, user_id=current_user.id),
                ConversationParticipant(conversation_id=conversation.id, user_id=other.id),
            ]
        )
        db.commit()
    except IntegrityError:
        # Lost a concurrent race on the unique direct key: reuse the winner.
        db.rollback()
        existing = db.scalar(select(Conversation).where(Conversation.direct_key == key))
        if existing is None:
            raise
        return existing, False
    db.refresh(conversation)
    return conversation, True


def create_group_conversation(
    db: Session, creator: User, title: str, participant_ids: list[UUID]
) -> Conversation:
    unique_ids = list(dict.fromkeys(participant_ids))
    if creator.id in unique_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Do not include yourself in participant_ids",
        )
    if len(unique_ids) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A group needs at least two other participants",
        )

    participants = db.scalars(
        select(User).where(
            User.id.in_(unique_ids),
            User.is_suspended.is_(False),
            User.deleted_at.is_(None),
        )
    ).all()
    if len(participants) != len(unique_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more participants were not found",
        )
    for participant in participants:
        if blocked_between(db, creator.id, participant.id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="A participant cannot be added to this group",
            )
        if not participant.allow_new_conversations:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="A participant is not accepting new conversations",
            )

    conversation = Conversation(kind="group", title=title)
    db.add(conversation)
    try:
        db.flush()
        db.add(
            ConversationParticipant(
                conversation_id=conversation.id, user_id=creator.id, role="admin"
            )
        )
        db.add_all(
            ConversationParticipant(conversation_id=conversation.id, user_id=user.id)
            for user in participants
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(conversation)
    return conversation


def _last_messages(
    db: Session, conversation_ids: list[UUID], user_id: UUID
) -> dict[UUID, Message]:
    if not conversation_ids:
        return {}
    ranked = (
        select(
            Message.id.label("id"),
            func.row_number()
            .over(
                partition_by=Message.conversation_id,
                order_by=(Message.created_at.desc(), Message.id.desc()),
            )
            .label("rank"),
        )
        .join(
            ConversationParticipant,
            and_(
                ConversationParticipant.conversation_id == Message.conversation_id,
                ConversationParticipant.user_id == user_id,
            ),
        )
        .where(
            Message.conversation_id.in_(conversation_ids),
            or_(
                ConversationParticipant.cleared_at.is_(None),
                Message.created_at > ConversationParticipant.cleared_at,
            ),
        )
        .subquery()
    )
    message_ids = [
        row[0]
        for row in db.execute(select(ranked.c.id).where(ranked.c.rank == 1)).all()
    ]
    if not message_ids:
        return {}
    messages = db.scalars(
        select(Message).options(joinedload(Message.sender)).where(Message.id.in_(message_ids))
    ).all()
    return {message.conversation_id: message for message in messages}


def _watermarks(
    db: Session, conversation_ids: list[UUID]
) -> dict[UUID, dict[UUID, tuple[datetime | None, datetime | None]]]:
    if not conversation_ids:
        return {}
    result: dict[UUID, dict[UUID, tuple[datetime | None, datetime | None]]] = {}
    for conversation_id, user_id, delivered_at, read_at in db.execute(
        select(
            ConversationParticipant.conversation_id,
            ConversationParticipant.user_id,
            ConversationParticipant.last_delivered_at,
            ConversationParticipant.last_read_at,
        ).where(ConversationParticipant.conversation_id.in_(conversation_ids))
    ).all():
        result.setdefault(conversation_id, {})[user_id] = (delivered_at, read_at)
    return result


def _unread_by_conversation(
    db: Session, user_id: UUID, conversation_ids: list[UUID] | None = None
) -> dict[UUID, int]:
    query = (
        select(Message.conversation_id, func.count())
        .join(
            ConversationParticipant,
            and_(
                ConversationParticipant.conversation_id == Message.conversation_id,
                ConversationParticipant.user_id == user_id,
            ),
        )
        .where(
            Message.sender_id != user_id,
            Message.deleted_at.is_(None),
            or_(
                ConversationParticipant.cleared_at.is_(None),
                Message.created_at > ConversationParticipant.cleared_at,
            ),
            or_(
                ConversationParticipant.last_read_at.is_(None),
                Message.created_at > ConversationParticipant.last_read_at,
            ),
        )
        .group_by(Message.conversation_id)
    )
    if conversation_ids is not None:
        query = query.where(Message.conversation_id.in_(conversation_ids))
    return {conversation_id: count for conversation_id, count in db.execute(query).all()}


def _message_summary(
    message: Message,
    viewer_id: UUID,
    watermarks: dict[UUID, tuple[datetime | None, datetime | None]],
    nicknames: dict[UUID, str] | None = None,
) -> MessageSummary:
    nicknames = nicknames or {}
    if message.sender_id == viewer_id:
        other_ids = [user_id for user_id in watermarks if user_id != viewer_id]
        is_delivered = bool(other_ids) and all(
            _reached(watermarks[user_id][0], message.created_at) for user_id in other_ids
        )
        is_read = bool(other_ids) and all(
            _reached(watermarks[user_id][1], message.created_at) for user_id in other_ids
        )
    else:
        delivered_at, read_at = watermarks.get(viewer_id, (None, None))
        is_delivered = _reached(delivered_at, message.created_at)
        is_read = _reached(read_at, message.created_at)

    if is_read:
        message_status = "read"
    elif is_delivered:
        message_status = "delivered"
    else:
        message_status = "sent"

    reactions: dict[str, dict] = {}
    if message.deleted_at is None:
        for reaction in message.reactions:
            entry = reactions.setdefault(
                reaction.emoji, {"count": 0, "by_me": False, "users": set()}
            )
            entry["count"] += 1
            entry["users"].add(reaction.user_id)
            if reaction.user_id == viewer_id:
                entry["by_me"] = True

    reply_to = None
    if message.reply_to is not None and message.deleted_at is None:
        reply = message.reply_to
        reply_to = ReplyPreview(
            id=reply.id,
            sender_name=(
                nicknames.get(reply.sender_id)
                or (reply.sender.display_name if reply.sender else "Unknown")
            ),
            content=None if reply.deleted_at is not None else (reply.content[:160] or None),
            is_deleted=reply.deleted_at is not None,
        )

    return MessageSummary(
        id=message.id,
        conversation_id=message.conversation_id,
        sender=participant_summary(
            message.sender,
            viewer_id=viewer_id,
            nickname=nicknames.get(message.sender_id),
        ),
        content=message.content,
        client_message_id=message.client_message_id,
        created_at=message.created_at,
        is_mine=message.sender_id == viewer_id,
        is_delivered=is_delivered,
        is_read=is_read,
        status=message_status,
        attachments=(
            [attachment_summary(item) for item in message.attachments]
            if message.deleted_at is None
            else []
        ),
        reactions=[
            ReactionSummary(emoji=emoji, count=value["count"], reacted_by_me=value["by_me"])
            for emoji, value in reactions.items()
        ],
        reply_to=reply_to,
        is_deleted=message.deleted_at is not None,
        is_forwarded=message.forwarded_from_message_id is not None,
    )


def _message_summary_for_viewer(
    db: Session,
    message: Message,
    viewer_id: UUID,
    watermarks: dict[UUID, tuple[datetime | None, datetime | None]],
) -> MessageSummary:
    return _message_summary(
        message,
        viewer_id,
        watermarks,
        _contact_nicknames(
            db,
            viewer_id,
            [
                message.sender_id,
                *(
                    [message.reply_to.sender_id]
                    if message.reply_to is not None
                    else []
                ),
            ],
        ),
    )


def message_summary_for_viewer(db: Session, message: Message, viewer_id: UUID) -> MessageSummary:
    watermarks = _watermarks(db, [message.conversation_id]).get(message.conversation_id, {})
    return _message_summary_for_viewer(db, message, viewer_id, watermarks)


def _build_summaries(
    db: Session,
    current_user: User,
    conversations: list[Conversation],
    online_ids: set[UUID] | None = None,
) -> list[ConversationSummary]:
    if not conversations:
        return []
    ids = [conversation.id for conversation in conversations]
    watermarks = _watermarks(db, ids)
    last_messages = _last_messages(db, ids, current_user.id)
    unread = _unread_by_conversation(db, current_user.id, ids)
    self_memberships = {
        membership.conversation_id: membership
        for membership in db.scalars(
            select(ConversationParticipant).where(
                ConversationParticipant.conversation_id.in_(ids),
                ConversationParticipant.user_id == current_user.id,
            )
        ).all()
    }
    my_blocks = set(
        db.scalars(
            select(UserBlock.blocked_id).where(UserBlock.blocker_id == current_user.id)
        ).all()
    )
    blocks_against_me = set(
        db.scalars(
            select(UserBlock.blocker_id).where(UserBlock.blocked_id == current_user.id)
        ).all()
    )

    participants: dict[UUID, list[ParticipantSummary]] = {}
    participant_rows = db.execute(
        select(ConversationParticipant, User)
        .join(User, User.id == ConversationParticipant.user_id)
        .where(ConversationParticipant.conversation_id.in_(ids))
    ).all()
    nicknames = _contact_nicknames(
        db, current_user.id, [user.id for _, user in participant_rows]
    )
    for membership_row, user in participant_rows:
        summary = participant_summary(
            user, online_ids, current_user.id, nickname=nicknames.get(user.id)
        )
        summary.role = membership_row.role
        participants.setdefault(membership_row.conversation_id, []).append(summary)

    summaries: list[ConversationSummary] = []
    for conversation in conversations:
        people = participants.get(conversation.id, [])
        other = next((person for person in people if person.id != current_user.id), None)
        if conversation.kind == "direct" and other is None:
            continue
        last = last_messages.get(conversation.id)
        last_active = last.created_at if last is not None else conversation.created_at
        other_ids = [person.id for person in people if person.id != current_user.id]
        blocked_by_me = any(person_id in my_blocks for person_id in other_ids)
        blocked_me = any(person_id in blocks_against_me for person_id in other_ids)
        unavailable = bool(other and other.is_deleted) if conversation.kind == "direct" else False
        if blocked_by_me or blocked_me:
            for person in people:
                if person.id != current_user.id and (
                    person.id in my_blocks or person.id in blocks_against_me
                ):
                    person.is_online = False
                    person.last_seen_at = None
        summaries.append(
            ConversationSummary(
                id=conversation.id,
                kind=conversation.kind,
                title=conversation.title,
                created_at=conversation.created_at,
                last_active_at=last_active,
                participants=people,
                other_participant=other if conversation.kind == "direct" else None,
                last_message=(
                    _message_summary(
                        last,
                        current_user.id,
                        watermarks.get(conversation.id, {}),
                        nicknames,
                    )
                    if last is not None
                    else None
                ),
                unread_count=unread.get(conversation.id, 0),
                can_send=not (blocked_by_me or blocked_me or unavailable),
                blocked_by_me=blocked_by_me,
                blocked_me=blocked_me,
                is_muted=self_memberships[conversation.id].is_muted,
                is_archived=self_memberships[conversation.id].archived_at is not None,
                is_pinned=self_memberships[conversation.id].pinned_at is not None,
                role=self_memberships[conversation.id].role,
                can_manage=(
                    conversation.kind == "group"
                    and self_memberships[conversation.id].role == "admin"
                ),
            )
        )
    summaries.sort(
        key=lambda item: (
            0 if item.is_pinned else 1,
            -_utc(item.last_active_at).timestamp(),
        )
    )
    return summaries


def list_conversations(
    db: Session,
    current_user: User,
    online_ids: set[UUID] | None = None,
    archived: bool = False,
) -> list[ConversationSummary]:
    archived_filter = (
        ConversationParticipant.archived_at.is_not(None)
        if archived
        else ConversationParticipant.archived_at.is_(None)
    )
    conversations = db.scalars(
        select(Conversation)
        .join(
            ConversationParticipant,
            ConversationParticipant.conversation_id == Conversation.id,
        )
        .where(
            ConversationParticipant.user_id == current_user.id,
            archived_filter,
        )
    ).all()
    return _build_summaries(db, current_user, list(conversations), online_ids)


def get_conversation_detail(
    db: Session,
    current_user: User,
    conversation_id: UUID,
    online_ids: set[UUID] | None = None,
) -> ConversationDetail:
    conversation, _ = get_conversation_for_user(db, conversation_id, current_user.id)
    summaries = _build_summaries(db, current_user, [conversation], online_ids)
    if not summaries:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    summary = summaries[0]
    return ConversationDetail(**summary.model_dump())


def set_contact_nickname(
    db: Session,
    current_user: User,
    conversation_id: UUID,
    nickname: str | None,
) -> None:
    conversation, _ = get_conversation_for_user(db, conversation_id, current_user.id)
    if conversation.kind != "direct":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Contact nicknames are available in direct conversations",
        )
    contact_id = db.scalar(
        select(ConversationParticipant.user_id).where(
            ConversationParticipant.conversation_id == conversation.id,
            ConversationParticipant.user_id != current_user.id,
        )
    )
    if contact_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)

    normalized = nickname.strip() if nickname else ""
    if len(normalized) > 80:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Contact name must be 80 characters or fewer",
        )
    existing = db.get(ContactNickname, (current_user.id, contact_id))
    if not normalized:
        if existing is not None:
            db.delete(existing)
    elif existing is None:
        db.add(
            ContactNickname(
                owner_id=current_user.id,
                contact_id=contact_id,
                nickname=normalized,
            )
        )
    else:
        existing.nickname = normalized
    db.commit()


def list_messages(
    db: Session,
    current_user: User,
    conversation_id: UUID,
    limit: int,
    before: datetime | None,
    before_id: UUID | None,
) -> tuple[MessagePage, datetime | None]:
    conversation, membership = get_conversation_for_user(db, conversation_id, current_user.id)

    delivered_at = mark_conversation_delivered(db, conversation.id, current_user.id)

    conditions = [Message.conversation_id == conversation.id]
    if membership.cleared_at is not None:
        conditions.append(Message.created_at > membership.cleared_at)
    query = select(Message).options(joinedload(Message.sender)).where(*conditions)
    if before is not None and before_id is not None:
        query = query.where(
            or_(
                Message.created_at < before,
                and_(Message.created_at == before, Message.id < before_id),
            )
        )
    elif before is not None:
        query = query.where(Message.created_at < before)
    rows = db.scalars(
        query.order_by(Message.created_at.desc(), Message.id.desc()).limit(limit + 1)
    ).all()

    has_more = len(rows) > limit
    page = list(reversed(rows[:limit]))
    watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
    nicknames = _conversation_nicknames(db, current_user.id, conversation.id)
    next_before = page[0].created_at if has_more and page else None
    next_before_id = page[0].id if has_more and page else None
    return (
        MessagePage(
            items=[
                _message_summary(message, current_user.id, watermarks, nicknames)
                for message in page
            ],
            has_more=has_more,
            next_before=next_before,
            next_before_id=next_before_id,
        ),
        delivered_at,
    )


def _existing_client_message(
    db: Session, current_user: User, conversation_id: UUID, client_message_id: str
) -> Message | None:
    existing = db.scalar(
        select(Message)
        .options(joinedload(Message.sender))
        .where(
            Message.sender_id == current_user.id,
            Message.client_message_id == client_message_id,
        )
    )
    if existing is None:
        return None
    if existing.conversation_id != conversation_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="client_message_id was already used in another conversation",
        )
    return existing


def send_message(
    db: Session,
    current_user: User,
    conversation_id: UUID,
    content: str,
    client_message_id: str | None = None,
    attachment_ids: list[UUID] | None = None,
    reply_to_message_id: UUID | None = None,
) -> tuple[MessageSummary, list[UUID], bool]:
    conversation, membership = get_conversation_for_user(db, conversation_id, current_user.id)
    participant_ids = conversation_participant_ids(db, conversation.id)
    if any(
        other_id != current_user.id and blocked_between(db, current_user.id, other_id)
        for other_id in participant_ids
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot send messages in this conversation",
        )
    if conversation.kind == "direct":
        other = db.scalar(
            select(User).where(
                User.id.in_([value for value in participant_ids if value != current_user.id])
            )
        )
        if other is None or other.deleted_at is not None or other.is_suspended:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This user is no longer available",
            )

    if client_message_id:
        existing = _existing_client_message(db, current_user, conversation.id, client_message_id)
        if existing is not None:
            watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
            return (
                _message_summary_for_viewer(db, existing, current_user.id, watermarks),
                list(watermarks),
                False,
            )

    text = content.strip()
    attachments = pending_attachments(db, current_user, attachment_ids or [])
    if not text and not attachments:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Message must contain text or an attachment",
        )

    reply_to = None
    if reply_to_message_id is not None:
        reply_to = db.scalar(
            select(Message).where(
                Message.id == reply_to_message_id,
                Message.conversation_id == conversation.id,
                Message.deleted_at.is_(None),
            )
        )
        if reply_to is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Reply target not found",
            )

    sent_at = utcnow()
    message = Message(
        conversation_id=conversation.id,
        sender_id=current_user.id,
        content=text,
        client_message_id=client_message_id,
        reply_to_id=reply_to.id if reply_to is not None else None,
        created_at=sent_at,
    )
    db.add(message)
    try:
        db.flush()
        for attachment in attachments:
            attachment.message_id = message.id
        message.attachments = attachments
        # Sending implies the author has delivered and seen the conversation so far.
        membership.last_delivered_at = sent_at
        membership.last_read_at = sent_at
        db.commit()
    except IntegrityError:
        db.rollback()
        if client_message_id:
            existing = _existing_client_message(
                db, current_user, conversation.id, client_message_id
            )
            if existing is not None:
                watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
                return (
                    _message_summary_for_viewer(db, existing, current_user.id, watermarks),
                    list(watermarks),
                    False,
                )
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(message)
    message.sender = current_user
    watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
    participant_ids = list(watermarks)
    return _message_summary_for_viewer(db, message, current_user.id, watermarks), participant_ids, True


def mark_conversation_delivered(
    db: Session, conversation_id: UUID, user_id: UUID, at: datetime | None = None
) -> datetime | None:
    membership = _membership(db, conversation_id, user_id)
    if membership is None:
        return None
    watermark = at or utcnow()
    if membership.last_delivered_at is not None and _utc(membership.last_delivered_at) >= _utc(watermark):
        return None
    membership.last_delivered_at = watermark
    db.commit()
    return watermark


def mark_all_delivered_for_user(db: Session, user_id: UUID) -> tuple[datetime, list[UUID]]:
    watermark = utcnow()
    memberships = db.scalars(
        select(ConversationParticipant).where(ConversationParticipant.user_id == user_id)
    ).all()
    conversation_ids = [membership.conversation_id for membership in memberships]
    if not conversation_ids:
        return watermark, []

    latest_rows = db.execute(
        select(Message.conversation_id, func.max(Message.created_at))
        .where(
            Message.conversation_id.in_(conversation_ids),
            Message.sender_id != user_id,
        )
        .group_by(Message.conversation_id)
    ).all()
    latest = {conversation_id: created_at for conversation_id, created_at in latest_rows}

    changed: list[UUID] = []
    for membership in memberships:
        newest = latest.get(membership.conversation_id)
        if newest is None:
            continue
        if membership.last_delivered_at is not None and _utc(membership.last_delivered_at) >= _utc(newest):
            continue
        membership.last_delivered_at = watermark
        changed.append(membership.conversation_id)
    if changed:
        db.commit()
    return watermark, changed


def mark_conversation_read(
    db: Session, current_user: User, conversation_id: UUID, message_id: UUID | None
) -> MarkReadResponse:
    conversation, membership = get_conversation_for_user(db, conversation_id, current_user.id)
    watermark = utcnow()
    if message_id is not None:
        message = db.scalar(
            select(Message).where(
                Message.id == message_id,
                Message.conversation_id == conversation.id,
            )
        )
        if message is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
        watermark = _utc(message.created_at)

    if membership.last_read_at is not None and _utc(membership.last_read_at) > watermark:
        watermark = _utc(membership.last_read_at)
    membership.last_read_at = watermark
    if membership.last_delivered_at is None or _utc(membership.last_delivered_at) < watermark:
        membership.last_delivered_at = watermark
    db.commit()

    unread = db.scalar(
        select(func.count())
        .select_from(Message)
        .where(
            Message.conversation_id == conversation.id,
            Message.sender_id != current_user.id,
            Message.created_at > watermark,
            Message.deleted_at.is_(None),
        )
    ) or 0
    return MarkReadResponse(
        conversation_id=conversation.id,
        last_read_at=watermark,
        unread_count=unread,
    )


def recover_messages(
    db: Session,
    current_user: User,
    conversation_id: UUID,
    after_id: UUID,
    limit: int,
) -> tuple[MessageRecoveryPage, datetime | None]:
    """Return messages strictly after a known message ID, in send order."""
    conversation, membership = get_conversation_for_user(db, conversation_id, current_user.id)
    delivered_at = mark_conversation_delivered(db, conversation.id, current_user.id)

    cursor = db.scalar(
        select(Message).where(
            Message.id == after_id,
            Message.conversation_id == conversation.id,
        )
    )
    if cursor is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message cursor not found")

    rows = db.scalars(
        select(Message)
        .options(joinedload(Message.sender))
        .where(
            Message.conversation_id == conversation.id,
            or_(
                Message.created_at > cursor.created_at,
                and_(Message.created_at == cursor.created_at, Message.id > cursor.id),
            ),
            *(
                [Message.created_at > membership.cleared_at]
                if membership.cleared_at is not None
                else []
            ),
        )
        .order_by(Message.created_at.asc(), Message.id.asc())
        .limit(limit + 1)
    ).all()

    has_more = len(rows) > limit
    page = rows[:limit]
    watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
    nicknames = _conversation_nicknames(db, current_user.id, conversation.id)
    latest_id = page[-1].id if page else after_id
    return (
        MessageRecoveryPage(
            items=[
                _message_summary(message, current_user.id, watermarks, nicknames)
                for message in page
            ],
            has_more=has_more,
            latest_id=latest_id,
        ),
        delivered_at,
    )


def conversation_ids_for_user(db: Session, user_id: UUID) -> list[UUID]:
    return list(
        db.scalars(
            select(ConversationParticipant.conversation_id).where(
                ConversationParticipant.user_id == user_id
            )
        ).all()
    )


def unread_counts(db: Session, current_user: User) -> UnreadCountResponse:
    counts = _unread_by_conversation(db, current_user.id)
    items = [
        UnreadConversation(conversation_id=conversation_id, unread_count=count)
        for conversation_id, count in sorted(counts.items(), key=lambda item: item[1], reverse=True)
        if count > 0
    ]
    return UnreadCountResponse(total_unread=sum(item.unread_count for item in items), conversations=items)


def conversation_participant_ids(db: Session, conversation_id: UUID) -> list[UUID]:
    return list(
        db.scalars(
            select(ConversationParticipant.user_id).where(
                ConversationParticipant.conversation_id == conversation_id
            )
        ).all()
    )


def is_conversation_member(db: Session, conversation_id: UUID, user_id: UUID) -> bool:
    return _membership(db, conversation_id, user_id) is not None


def conversation_partner_ids(db: Session, conversation_id: UUID, user_id: UUID) -> list[UUID]:
    return list(
        db.scalars(
            select(ConversationParticipant.user_id).where(
                ConversationParticipant.conversation_id == conversation_id,
                ConversationParticipant.user_id != user_id,
            )
        ).all()
    )


def peer_user_ids(db: Session, user_id: UUID) -> list[UUID]:
    conversation_ids = select(ConversationParticipant.conversation_id).where(
        ConversationParticipant.user_id == user_id
    )
    blocked_by_me = select(UserBlock.blocked_id).where(UserBlock.blocker_id == user_id)
    blocked_me = select(UserBlock.blocker_id).where(UserBlock.blocked_id == user_id)
    return list(
        db.scalars(
            select(ConversationParticipant.user_id)
            .where(
                ConversationParticipant.conversation_id.in_(conversation_ids),
                ConversationParticipant.user_id != user_id,
                ~ConversationParticipant.user_id.in_(blocked_by_me),
                ~ConversationParticipant.user_id.in_(blocked_me),
            )
            .distinct()
        ).all()
    )


def _message_or_404(db: Session, conversation_id: UUID, message_id: UUID) -> Message:
    message = db.scalar(
        select(Message)
        .options(joinedload(Message.sender))
        .where(Message.id == message_id, Message.conversation_id == conversation_id)
    )
    if message is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    return message


def delete_message(
    db: Session, current_user: User, conversation_id: UUID, message_id: UUID
) -> MessageSummary:
    conversation, _ = get_conversation_for_user(db, conversation_id, current_user.id)
    message = _message_or_404(db, conversation.id, message_id)
    if message.sender_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the sender can delete this message")
    if message.deleted_at is None:
        message.deleted_at = utcnow()
        message.content = ""
        db.commit()
        db.refresh(message)
    watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
    return _message_summary_for_viewer(db, message, current_user.id, watermarks)


def add_reaction(
    db: Session, current_user: User, conversation_id: UUID, message_id: UUID, emoji: str
) -> MessageSummary:
    conversation, _ = get_conversation_for_user(db, conversation_id, current_user.id)
    message = _message_or_404(db, conversation.id, message_id)
    if message.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Message is deleted")
    from app.models import MessageReaction

    existing = db.get(MessageReaction, (message.id, current_user.id, emoji))
    if existing is None:
        db.add(MessageReaction(message_id=message.id, user_id=current_user.id, emoji=emoji))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
    db.refresh(message)
    watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
    return _message_summary_for_viewer(db, message, current_user.id, watermarks)


def remove_reaction(
    db: Session, current_user: User, conversation_id: UUID, message_id: UUID, emoji: str
) -> MessageSummary:
    conversation, _ = get_conversation_for_user(db, conversation_id, current_user.id)
    message = _message_or_404(db, conversation.id, message_id)
    from app.models import MessageReaction

    existing = db.get(MessageReaction, (message.id, current_user.id, emoji))
    if existing is not None:
        db.delete(existing)
        db.commit()
        db.refresh(message)
    watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
    return _message_summary_for_viewer(db, message, current_user.id, watermarks)


def forward_message(
    db: Session, current_user: User, message_id: UUID, target_conversation_id: UUID
) -> tuple[MessageSummary, list[UUID]]:
    source = db.scalar(
        select(Message)
        .options(joinedload(Message.sender), selectinload(Message.attachments))
        .where(Message.id == message_id)
    )
    if source is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    get_conversation_for_user(db, source.conversation_id, current_user.id)
    if source.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Message is deleted")

    conversation, membership = get_conversation_for_user(
        db, target_conversation_id, current_user.id
    )
    participant_ids = conversation_participant_ids(db, conversation.id)
    if any(
        other_id != current_user.id and blocked_between(db, current_user.id, other_id)
        for other_id in participant_ids
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You cannot send messages in this conversation")

    sent_at = utcnow()
    message = Message(
        conversation_id=conversation.id,
        sender_id=current_user.id,
        content=source.content,
        forwarded_from_message_id=source.id,
        created_at=sent_at,
    )
    db.add(message)
    try:
        db.flush()
        from app.models import Attachment

        for item in source.attachments:
            db.add(
                Attachment(
                    message_id=message.id,
                    uploader_id=current_user.id,
                    storage_key=item.storage_key,
                    original_filename=item.original_filename,
                    content_type=item.content_type,
                    size_bytes=item.size_bytes,
                    kind=item.kind,
                    width=item.width,
                    height=item.height,
                )
            )
        membership.last_delivered_at = sent_at
        membership.last_read_at = sent_at
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(message)
    message.sender = current_user
    watermarks = _watermarks(db, [conversation.id]).get(conversation.id, {})
    return _message_summary_for_viewer(db, message, current_user.id, watermarks), list(watermarks)


def mark_conversation_unread(
    db: Session, current_user: User, conversation_id: UUID
) -> MarkReadResponse:
    conversation, membership = get_conversation_for_user(db, conversation_id, current_user.id)
    query = select(Message).where(
        Message.conversation_id == conversation.id,
        Message.sender_id != current_user.id,
        Message.deleted_at.is_(None),
    )
    if membership.cleared_at is not None:
        query = query.where(Message.created_at > membership.cleared_at)
    latest = db.scalar(query.order_by(Message.created_at.desc()).limit(1))
    if latest is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No messages to mark unread")
    membership.last_read_at = _utc(latest.created_at) - timedelta(microseconds=1)
    db.commit()
    unread = db.scalar(
        select(func.count())
        .select_from(Message)
        .where(
            Message.conversation_id == conversation.id,
            Message.sender_id != current_user.id,
            Message.created_at > membership.last_read_at,
            Message.deleted_at.is_(None),
        )
    ) or 0
    return MarkReadResponse(
        conversation_id=conversation.id,
        last_read_at=membership.last_read_at,
        unread_count=unread,
    )


def set_conversation_flag(
    db: Session, current_user: User, conversation_id: UUID, flag: str, value: bool
) -> None:
    _, membership = get_conversation_for_user(db, conversation_id, current_user.id)
    if flag == "muted":
        membership.is_muted = value
    elif flag == "archived":
        membership.archived_at = utcnow() if value else None
    elif flag == "pinned":
        membership.pinned_at = utcnow() if value else None
    else:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown flag")
    db.commit()


def clear_conversation_history(
    db: Session, current_user: User, conversation_id: UUID
) -> None:
    _, membership = get_conversation_for_user(db, conversation_id, current_user.id)
    now = utcnow()
    membership.cleared_at = now
    membership.last_read_at = now
    membership.last_delivered_at = now
    db.commit()


def _group_membership(
    db: Session, conversation_id: UUID, user_id: UUID
) -> tuple[Conversation, ConversationParticipant]:
    conversation, membership = get_conversation_for_user(db, conversation_id, user_id)
    if conversation.kind != "group":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Not a group conversation")
    return conversation, membership


def update_group_title(
    db: Session, current_user: User, conversation_id: UUID, title: str
) -> Conversation:
    conversation, membership = _group_membership(db, conversation_id, current_user.id)
    if membership.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only group admins can rename this group")
    conversation.title = title.strip()
    db.commit()
    db.refresh(conversation)
    return conversation


def add_group_participants(
    db: Session, current_user: User, conversation_id: UUID, user_ids: list[UUID]
) -> Conversation:
    conversation, membership = _group_membership(db, conversation_id, current_user.id)
    if membership.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only group admins can add members")
    existing_ids = set(conversation_participant_ids(db, conversation.id))
    unique_ids = [value for value in dict.fromkeys(user_ids) if value not in existing_ids]
    if not unique_ids:
        return conversation
    users = db.scalars(
        select(User).where(
            User.id.in_(unique_ids),
            User.deleted_at.is_(None),
            User.is_suspended.is_(False),
        )
    ).all()
    if len(users) != len(unique_ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="One or more users were not found")
    for user in users:
        if blocked_between(db, current_user.id, user.id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="A user cannot be added to this group")
        if not user.allow_new_conversations:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="A user is not accepting new conversations")
        db.add(ConversationParticipant(conversation_id=conversation.id, user_id=user.id, role="member"))
    db.commit()
    db.refresh(conversation)
    return conversation


def remove_group_participant(
    db: Session, current_user: User, conversation_id: UUID, target_id: UUID
) -> Conversation:
    conversation, membership = _group_membership(db, conversation_id, current_user.id)
    if target_id != current_user.id and membership.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only group admins can remove members")
    target = _membership(db, conversation.id, target_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant not found")

    total = db.scalar(
        select(func.count())
        .select_from(ConversationParticipant)
        .where(ConversationParticipant.conversation_id == conversation.id)
    ) or 0
    if total <= 1:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The last member cannot leave the group")

    was_admin = target.role == "admin"
    db.delete(target)
    db.flush()
    if was_admin:
        replacement = db.scalar(
            select(ConversationParticipant)
            .where(ConversationParticipant.conversation_id == conversation.id)
            .order_by(ConversationParticipant.joined_at.asc())
            .limit(1)
        )
        if replacement is not None:
            replacement.role = "admin"
    db.commit()
    db.refresh(conversation)
    return conversation
