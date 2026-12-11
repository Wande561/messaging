from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class StatusCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["photo", "text"] = "text"
    attachment_id: UUID | None = None
    caption: str | None = Field(default=None, max_length=500)
    text: str | None = Field(default=None, max_length=280)
    bg_color: str = Field(default="#153b2b", max_length=16)


class StatusResponse(BaseModel):
    id: UUID
    user_id: UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    kind: str
    image_url: str | None = None
    caption: str | None = None
    text: str | None = None
    bg_color: str
    created_at: datetime
    expires_at: datetime
    viewed_by_me: bool = False
    view_count: int = 0


class StatusGroupResponse(BaseModel):
    user_id: UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    viewed_all: bool = False
    statuses: list[StatusResponse]


class StatusViewerResponse(BaseModel):
    id: UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    viewed_at: datetime


class StatusSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    audience: Literal["conversations", "only_me"]
