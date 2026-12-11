from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class CrewMemberResponse(BaseModel):
    id: UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    role: str = "member"
    joined_at: datetime


class CrewSummaryResponse(BaseModel):
    id: UUID
    name: str
    description: str | None = None
    emoji: str
    color: str
    avatar_url: str | None = None
    member_count: int
    role: str
    conversation_id: UUID | None = None
    created_at: datetime


class CrewDetailResponse(CrewSummaryResponse):
    created_by: UUID
    members: list[CrewMemberResponse]


class CrewCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    emoji: str = Field(default="🫂", max_length=12)
    color: str = Field(default="sage", max_length=20)
    avatar_attachment_id: UUID | None = None
    member_ids: list[UUID] = Field(default_factory=list, max_length=30)


class CrewUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    emoji: str | None = Field(default=None, max_length=12)
    color: str | None = Field(default=None, max_length=20)
    avatar_attachment_id: UUID | None = None


class CrewMemberAddRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: UUID


class PlanCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    starts_at: datetime | None = None
    location: str | None = Field(default=None, max_length=160)
    status: Literal["idea", "confirmed", "done"] = "idea"


class PlanUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    starts_at: datetime | None = None
    location: str | None = Field(default=None, max_length=160)
    status: Literal["idea", "confirmed", "done"] | None = None


class PlanAttendeeResponse(BaseModel):
    id: UUID
    display_name: str
    avatar_url: str | None = None
    status: str


class PlanResponse(BaseModel):
    id: UUID
    title: str
    description: str | None = None
    starts_at: datetime | None = None
    location: str | None = None
    status: str
    created_by: UUID
    created_at: datetime
    attendees: list[PlanAttendeeResponse]
    my_status: str | None = None
    going_count: int = 0
    maybe_count: int = 0
    out_count: int = 0


class RsvpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["going", "maybe", "out"]


class PotEntryCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["contribution", "expense"] = "contribution"
    amount_cents: int = Field(gt=0, le=1_000_000_000)
    note: str = Field(default="", max_length=160)
    occurred_on: date | None = None


class PotEntryResponse(BaseModel):
    id: UUID
    user_id: UUID
    display_name: str
    kind: str
    amount_cents: int
    note: str
    occurred_on: date
    created_at: datetime


class PotSummaryResponse(BaseModel):
    contributions_total_cents: int
    expenses_total_cents: int
    balance_cents: int
    entries: list[PotEntryResponse]


class ReelItemCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str | None = Field(default=None, max_length=1000)
    attachment_id: UUID | None = None

    def has_content(self) -> bool:
        return bool((self.text or "").strip()) or self.attachment_id is not None


class ReelItemResponse(BaseModel):
    id: UUID
    user_id: UUID
    display_name: str
    kind: str
    text: str | None = None
    attachment_url: str | None = None
    created_at: datetime


class BucketItemCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=160)


class BucketItemResponse(BaseModel):
    id: UUID
    title: str
    done: bool
    created_by: UUID
    created_at: datetime


class PollCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=160)
    options: list[str] = Field(min_length=2, max_length=6)


class PollVoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    option_index: int = Field(ge=0, le=5)


class PollResponse(BaseModel):
    id: UUID
    question: str
    options: list[str]
    counts: list[int]
    total_votes: int
    my_vote: int | None = None
    created_by: UUID
    created_by_name: str
    created_at: datetime


class MilestoneCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=120)
    note: str | None = Field(default=None, max_length=500)
    achieved_on: date | None = None


class MilestoneResponse(BaseModel):
    id: UUID
    title: str
    note: str | None = None
    achieved_on: date
    created_at: datetime


class TraditionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=120)
    cadence: str = Field(default="Monthly", max_length=40)
    next_on: date | None = None


class TraditionResponse(BaseModel):
    id: UUID
    title: str
    cadence: str
    next_on: date | None = None
    created_at: datetime


AUX_EMOJIS = ("❤️", "🔥", "🥹", "😂", "🔁")


class AuxShareRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    song_title: str = Field(min_length=1, max_length=160)
    artist: str = Field(default="", max_length=160)
    url: str = Field(min_length=1, max_length=2000)
    cover_url: str | None = Field(default=None, max_length=2000)


class AuxReactionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    emoji: str = Field(min_length=1, max_length=8)


class AuxReactionResponse(BaseModel):
    emoji: str
    count: int
    reacted_by_me: bool


class AuxEntryResponse(BaseModel):
    id: UUID
    user_id: UUID
    user_name: str
    song_title: str
    artist: str
    url: str
    cover_url: str | None = None
    for_date: date
    created_at: datetime
    reactions: list[AuxReactionResponse]


class AuxTodayResponse(BaseModel):
    entry: AuxEntryResponse | None = None
    turn_user_id: UUID | None = None
    turn_user_name: str | None = None
    is_my_turn: bool = False
    playlist: list[AuxEntryResponse] = Field(default_factory=list)
    month_playlist: list[AuxEntryResponse] = Field(default_factory=list)
    month_song_count: int = 0
    month_artists: list[str] = Field(default_factory=list)


class RecapResponse(BaseModel):
    month: str
    plans: int
    completed_plans: int
    pot_contributions_cents: int
    pot_expenses_cents: int
    reel_items: int
    aux_songs: int
    milestones: int
    traditions: int
    member_count: int
    top_artists: list[str] = Field(default_factory=list)
