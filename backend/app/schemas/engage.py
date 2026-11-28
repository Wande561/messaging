from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class DiscoveryItemResponse(BaseModel):
    id: str
    category: str
    title: str
    subtitle: str
    city: str
    province: str
    summary: str
    description: str
    emoji: str
    tags: list[str]
    url: str | None = None
    price: str | None = None
    date: str | None = None
    featured: bool = False
    saved: bool = False


class OpportunityResponse(BaseModel):
    id: str
    type: str
    title: str
    organisation: str
    location: str
    summary: str
    closes_on: str | None = None
    url: str | None = None
    tags: list[str]
    saved: bool = False


class DiscoveryListResponse(BaseModel):
    items: list[DiscoveryItemResponse]
    categories: list[dict[str, str]]
    cities: list[str]
    saved_ids: list[str]


class OpportunityListResponse(BaseModel):
    items: list[OpportunityResponse]
    saved_ids: list[str]


class SavedItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    item_id: str = Field(min_length=1, max_length=80)
    kind: Literal["discovery", "opportunity"] = "discovery"


class SavedItemResponse(BaseModel):
    item_id: str
    kind: str
    saved: bool


class DashboardSectionsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sections: list[str] = Field(min_length=1, max_length=20)


class DashboardPreferenceResponse(BaseModel):
    sections: list[str]


class WalletTransactionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["expense", "income"] = "expense"
    amount_cents: int = Field(gt=0, le=100_000_000)
    category: str = Field(min_length=1, max_length=40, default="Other")
    description: str = Field(default="", max_length=160)
    occurred_on: date = Field(default_factory=date.today)


class WalletTransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    kind: str
    amount_cents: int
    category: str
    description: str
    occurred_on: date
    created_at: datetime


class WalletBudgetCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: str = Field(min_length=1, max_length=40)
    limit_cents: int = Field(gt=0, le=100_000_000)


class WalletBudgetResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    category: str
    limit_cents: int


class WalletGoalCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=80)
    target_cents: int = Field(gt=0, le=1_000_000_000)
    target_date: date | None = None


class WalletGoalContribute(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount_cents: int = Field(gt=0, le=1_000_000_000)


class WalletGoalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    target_cents: int
    saved_cents: int
    target_date: date | None
    created_at: datetime


class WalletSubscriptionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=80)
    amount_cents: int = Field(gt=0, le=1_000_000_000)
    cycle: Literal["monthly", "yearly"] = "monthly"
    next_charge_on: date | None = None


class WalletSubscriptionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    active: bool


class WalletSubscriptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    amount_cents: int
    cycle: str
    next_charge_on: date | None
    active: bool


class WalletBillCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=80)
    amount_cents: int = Field(gt=0, le=1_000_000_000)
    due_on: date = Field(default_factory=date.today)
    repeat_rule: Literal["once", "monthly", "yearly"] = "once"


class WalletBillUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    paid: bool


class WalletBillResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    amount_cents: int
    due_on: date
    repeat_rule: str
    paid: bool


class CategorySpend(BaseModel):
    category: str
    spent_cents: int
    budget_cents: int


class WalletSummaryResponse(BaseModel):
    month: str
    month_label: str
    income_cents: int
    expense_cents: int
    budget_total_cents: int
    budget_left_cents: int
    saved_cents: int
    goals_target_cents: int
    subscription_monthly_cents: int
    categories: list[CategorySpend]
    recent_transactions: list[WalletTransactionResponse]
    budgets: list[WalletBudgetResponse]
    goals: list[WalletGoalResponse]
    subscriptions: list[WalletSubscriptionResponse]
    bills: list[WalletBillResponse]
    upcoming_bills: list[WalletBillResponse]


class QuizResponse(BaseModel):
    id: str
    category: str
    question: str
    options: list[str]
    answer: int
    explanation: str


class DashboardProgress(BaseModel):
    budget_total_cents: int
    budget_spent_cents: int
    saved_cents: int
    goals_target_cents: int
    saved_count: int
    active_goal: WalletGoalResponse | None = None
    achievements: list[str]


class DashboardDay(BaseModel):
    bills: list[WalletBillResponse]
    events: list[DiscoveryItemResponse]


class DashboardResponse(BaseModel):
    greeting: str
    first_name: str
    date: str
    date_label: str
    sections: list[str]
    available_sections: list[dict[str, str]]
    wallet: WalletSummaryResponse
    day: DashboardDay
    discover: list[DiscoveryItemResponse]
    opportunities: list[OpportunityResponse]
    quiz: QuizResponse
    challenge: dict[str, str]
    progress: DashboardProgress
    explore: list[DiscoveryItemResponse]
    saved_ids: list[str]
