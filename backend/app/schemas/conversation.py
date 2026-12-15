from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator


GroupTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class CreateConversationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    participant_id: UUID


class CreateGroupConversationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: GroupTitle
    participant_ids: list[UUID] = Field(min_length=2, max_length=50)


ClientMessageId = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)
]


class SendMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(default="", max_length=4000)
    client_message_id: ClientMessageId | None = None
    attachment_ids: list[UUID] = Field(default_factory=list, max_length=5)
    reply_to_message_id: UUID | None = None

    @model_validator(mode="after")
    def require_content_or_attachment(self):
        if not self.content.strip() and not self.attachment_ids:
            raise ValueError("Message must contain text or at least one attachment")
        return self


class ContactNameRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nickname: str | None = Field(default=None, max_length=80)

    @field_validator("nickname")
    @classmethod
    def normalize_nickname(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class MarkReadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message_id: UUID | None = None


class AttachmentSummary(BaseModel):
    id: UUID
    kind: str
    url: str
    filename: str | None
    content_type: str
    size_bytes: int
    width: int | None
    height: int | None


class ReactionSummary(BaseModel):
    emoji: str
    count: int
    reacted_by_me: bool


class ReplyPreview(BaseModel):
    id: UUID
    sender_name: str
    content: str | None
    is_deleted: bool


class ParticipantSummary(BaseModel):
    id: UUID
    username: str
    display_name: str
    nickname: str | None = None
    avatar_url: str | None
    status: str
    is_online: bool = False
    is_deleted: bool = False
    last_seen_at: datetime | None = None
    role: str = "member"


class MessageSummary(BaseModel):
    id: UUID
    conversation_id: UUID
    sender: ParticipantSummary
    content: str
    client_message_id: str | None
    created_at: datetime
    is_mine: bool
    is_delivered: bool
    is_read: bool
    status: Literal["sent", "delivered", "read"]
    attachments: list[AttachmentSummary] = []
    reactions: list[ReactionSummary] = []
    reply_to: ReplyPreview | None = None
    is_deleted: bool = False
    is_forwarded: bool = False


class ConversationSummary(BaseModel):
    id: UUID
    kind: str
    title: str | None
    created_at: datetime
    last_active_at: datetime
    participants: list[ParticipantSummary]
    other_participant: ParticipantSummary | None
    last_message: MessageSummary | None
    unread_count: int
    can_send: bool
    blocked_by_me: bool
    blocked_me: bool
    is_muted: bool = False
    is_archived: bool = False
    is_pinned: bool = False
    role: str = "member"
    can_manage: bool = False


class ConversationDetail(ConversationSummary):
    pass


class MessagePage(BaseModel):
    items: list[MessageSummary]
    has_more: bool
    next_before: datetime | None
    next_before_id: UUID | None


class MessageRecoveryPage(BaseModel):
    items: list[MessageSummary]
    has_more: bool
    latest_id: UUID | None


class MarkReadResponse(BaseModel):
    conversation_id: UUID
    last_read_at: datetime
    unread_count: int


class UnreadConversation(BaseModel):
    conversation_id: UUID
    unread_count: int


class UnreadCountResponse(BaseModel):
    total_unread: int
    conversations: list[UnreadConversation]


class ReactionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    emoji: Literal["❤️", "👍", "😂", "😮", "😢"]


class ForwardRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    conversation_id: UUID


class ConversationFlagRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: bool


class GroupUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: GroupTitle


class GroupParticipantsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_ids: list[UUID] = Field(min_length=1, max_length=50)


class PushSubscriptionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    endpoint: str = Field(min_length=10, max_length=2048)
    keys: dict[str, str]
