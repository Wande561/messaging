from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints


DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Bio = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Status = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Username = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=64)]


class ProfileUpdateRequest(BaseModel):
    """Only profile fields are accepted; ownership always comes from the session."""

    model_config = ConfigDict(extra="forbid")

    username: Username | None = None
    display_name: DisplayName | None = None
    bio: Bio | None = None
    status: Status | None = None


class PublicProfileResponse(BaseModel):
    id: UUID
    username: str
    display_name: str
    bio: str | None
    status: str
    avatar_url: str | None
    created_at: datetime
    is_blocked: bool = False
    can_message: bool = False
    is_online: bool = False
    last_seen_at: datetime | None = None


class PrivateProfileResponse(PublicProfileResponse):
    email: EmailStr | None
    email_verified: bool
    discoverable: bool
    profile_visibility: str
    allow_new_conversations: bool
    show_online_status: bool
    show_last_seen: bool


class UserSearchResult(BaseModel):
    id: UUID
    username: str
    display_name: str
    bio: str | None
    status: str
    avatar_url: str | None


class UserSearchResponse(BaseModel):
    items: list[UserSearchResult]
    total: int
    page: int
    page_size: int
    has_more: bool


class UserSuggestion(BaseModel):
    username: str
    display_name: str
    avatar_url: str | None


class UserSuggestionResponse(BaseModel):
    items: list[UserSuggestion]


class PrivacySettingsResponse(BaseModel):
    discoverable: bool
    profile_visibility: str
    allow_new_conversations: bool
    show_online_status: bool
    show_last_seen: bool


class PrivacySettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    discoverable: bool | None = None
    profile_visibility: Literal["everyone", "registered", "private"] | None = None
    allow_new_conversations: bool | None = None
    show_online_status: bool | None = None
    show_last_seen: bool | None = None


class BlockUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: UUID


class BlockedUserResponse(BaseModel):
    id: UUID
    username: str
    display_name: str
    avatar_url: str | None
    blocked_at: datetime


class PaginationParams(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=10, ge=1, le=50)
