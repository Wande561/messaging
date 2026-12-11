from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_same_origin
from app.db.session import get_db
from app.models import User
from app.realtime import (
    manager,
    notify_conversation_created,
    notify_conversation_updated,
    notify_delivery,
    notify_message_deleted,
    notify_new_message,
    notify_reaction,
    notify_read,
)
from app.schemas.conversation import (
    ConversationDetail,
    ConversationSummary,
    ContactNameRequest,
    ConversationFlagRequest,
    CreateConversationRequest,
    CreateGroupConversationRequest,
    ForwardRequest,
    GroupParticipantsRequest,
    GroupUpdateRequest,
    MarkReadRequest,
    MarkReadResponse,
    MessagePage,
    MessageRecoveryPage,
    MessageSummary,
    ReactionRequest,
    SendMessageRequest,
    UnreadCountResponse,
)
from app.services.conversations import (
    add_group_participants,
    add_reaction,
    clear_conversation_history,
    create_group_conversation,
    create_or_get_direct_conversation,
    delete_message,
    forward_message,
    get_conversation_detail,
    list_conversations,
    list_messages,
    mark_conversation_read,
    mark_conversation_unread,
    recover_messages,
    remove_group_participant,
    remove_reaction,
    send_message,
    set_conversation_flag,
    set_contact_nickname,
    unread_counts,
    update_group_title,
)

router = APIRouter(
    prefix="/api/conversations",
    tags=["conversations"],
    dependencies=[Depends(require_same_origin)],
)


@router.get("/unread-count", response_model=UnreadCountResponse)
def get_unread_count(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UnreadCountResponse:
    return unread_counts(db, user)


@router.post("/group", response_model=ConversationDetail, status_code=status.HTTP_201_CREATED)
def create_group(
    payload: CreateGroupConversationRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    conversation = create_group_conversation(db, user, payload.title, payload.participant_ids)
    background_tasks.add_task(notify_conversation_created, conversation.id)
    return get_conversation_detail(db, user, conversation.id, manager.online_ids())


@router.post("", response_model=ConversationDetail, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: CreateConversationRequest,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    conversation, created = create_or_get_direct_conversation(db, user, payload.participant_id)
    if not created:
        response.status_code = status.HTTP_200_OK
    else:
        background_tasks.add_task(notify_conversation_created, conversation.id)
    return get_conversation_detail(db, user, conversation.id, manager.online_ids())


@router.get("", response_model=list[ConversationSummary])
def get_conversations(
    archived: bool = Query(default=False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ConversationSummary]:
    return list_conversations(db, user, manager.online_ids(), archived=archived)


@router.get("/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.get("/{conversation_id}/messages", response_model=MessagePage)
def get_conversation_messages(
    conversation_id: UUID,
    background_tasks: BackgroundTasks,
    limit: int = Query(default=30, ge=1, le=100),
    before: datetime | None = Query(default=None),
    before_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessagePage:
    page, delivered_at = list_messages(
        db, user, conversation_id, limit, before, before_id
    )
    if delivered_at is not None:
        background_tasks.add_task(notify_delivery, conversation_id, user.id, delivered_at)
    return page


@router.get("/{conversation_id}/messages/recovery", response_model=MessageRecoveryPage)
def recover_conversation_messages(
    conversation_id: UUID,
    background_tasks: BackgroundTasks,
    after_id: UUID = Query(...),
    limit: int = Query(default=100, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageRecoveryPage:
    page, delivered_at = recover_messages(db, user, conversation_id, after_id, limit)
    if delivered_at is not None:
        background_tasks.add_task(notify_delivery, conversation_id, user.id, delivered_at)
    return page


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageSummary,
    status_code=status.HTTP_201_CREATED,
)
def create_message(
    conversation_id: UUID,
    payload: SendMessageRequest,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageSummary:
    message, _participants, created = send_message(
        db,
        user,
        conversation_id,
        payload.content,
        payload.client_message_id,
        payload.attachment_ids,
        payload.reply_to_message_id,
    )
    if not created:
        response.status_code = status.HTTP_200_OK
    else:
        background_tasks.add_task(notify_new_message, conversation_id, message.id)
    return message


@router.post("/{conversation_id}/read", response_model=MarkReadResponse)
def mark_read(
    conversation_id: UUID,
    background_tasks: BackgroundTasks,
    payload: MarkReadRequest | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MarkReadResponse:
    result = mark_conversation_read(
        db,
        user,
        conversation_id,
        payload.message_id if payload is not None else None,
    )
    background_tasks.add_task(notify_read, conversation_id, user.id, result.last_read_at)
    return result


@router.delete("/{conversation_id}/messages/{message_id}", response_model=MessageSummary)
def remove_message(
    conversation_id: UUID,
    message_id: UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageSummary:
    message = delete_message(db, user, conversation_id, message_id)
    background_tasks.add_task(notify_message_deleted, conversation_id, message_id)
    background_tasks.add_task(notify_conversation_updated, conversation_id)
    return message


@router.post("/{conversation_id}/messages/{message_id}/reactions", response_model=MessageSummary)
def react_to_message(
    conversation_id: UUID,
    message_id: UUID,
    payload: ReactionRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageSummary:
    message = add_reaction(db, user, conversation_id, message_id, payload.emoji)
    background_tasks.add_task(notify_reaction, conversation_id, message_id)
    return message


@router.delete("/{conversation_id}/messages/{message_id}/reactions/{emoji}", response_model=MessageSummary)
def unreact_to_message(
    conversation_id: UUID,
    message_id: UUID,
    emoji: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageSummary:
    if emoji not in {"❤️", "👍", "😂", "😮", "😢"}:
        raise HTTPException(status_code=422, detail="Unsupported reaction")
    message = remove_reaction(db, user, conversation_id, message_id, emoji)
    background_tasks.add_task(notify_reaction, conversation_id, message_id)
    return message


@router.post("/{conversation_id}/messages/{message_id}/forward", response_model=MessageSummary, status_code=status.HTTP_201_CREATED)
def forward(
    conversation_id: UUID,
    message_id: UUID,
    payload: ForwardRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageSummary:
    message, _ = forward_message(db, user, message_id, payload.conversation_id)
    background_tasks.add_task(notify_new_message, payload.conversation_id, message.id)
    return message


@router.post("/{conversation_id}/unread", response_model=MarkReadResponse)
def mark_unread(
    conversation_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MarkReadResponse:
    return mark_conversation_unread(db, user, conversation_id)


@router.patch("/{conversation_id}/mute", response_model=ConversationDetail)
def set_mute(
    conversation_id: UUID,
    payload: ConversationFlagRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    set_conversation_flag(db, user, conversation_id, "muted", payload.value)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.patch("/{conversation_id}/archive", response_model=ConversationDetail)
def set_archive(
    conversation_id: UUID,
    payload: ConversationFlagRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    set_conversation_flag(db, user, conversation_id, "archived", payload.value)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.patch("/{conversation_id}/pin", response_model=ConversationDetail)
def set_pin(
    conversation_id: UUID,
    payload: ConversationFlagRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    set_conversation_flag(db, user, conversation_id, "pinned", payload.value)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.post("/{conversation_id}/clear", response_model=ConversationDetail)
def clear_history(
    conversation_id: UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    clear_conversation_history(db, user, conversation_id)
    background_tasks.add_task(notify_conversation_updated, conversation_id)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.patch("/{conversation_id}", response_model=ConversationDetail)
def rename_group(
    conversation_id: UUID,
    payload: GroupUpdateRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    update_group_title(db, user, conversation_id, payload.title)
    background_tasks.add_task(notify_conversation_updated, conversation_id)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.patch("/{conversation_id}/contact-name", response_model=ConversationDetail)
def rename_contact(
    conversation_id: UUID,
    payload: ContactNameRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    set_contact_nickname(db, user, conversation_id, payload.nickname)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.post("/{conversation_id}/participants", response_model=ConversationDetail)
def add_participants(
    conversation_id: UUID,
    payload: GroupParticipantsRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    add_group_participants(db, user, conversation_id, payload.user_ids)
    background_tasks.add_task(notify_conversation_updated, conversation_id)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.delete("/{conversation_id}/participants/{participant_id}", response_model=ConversationDetail)
def remove_participant(
    conversation_id: UUID,
    participant_id: UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ConversationDetail:
    if participant_id == user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Use the leave endpoint to leave a group")
    remove_group_participant(db, user, conversation_id, participant_id)
    background_tasks.add_task(notify_conversation_updated, conversation_id)
    return get_conversation_detail(db, user, conversation_id, manager.online_ids())


@router.post("/{conversation_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave_group(
    conversation_id: UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    remove_group_participant(db, user, conversation_id, user.id)
    background_tasks.add_task(notify_conversation_updated, conversation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
