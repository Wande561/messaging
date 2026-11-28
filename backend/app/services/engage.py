from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import content
from app.models import (
    DashboardPreference,
    SavedItem,
    User,
    WalletBill,
    WalletBudget,
    WalletGoal,
    WalletSubscription,
    WalletTransaction,
)
from app.schemas.engage import (
    CategorySpend,
    DashboardDay,
    DashboardPreferenceResponse,
    DashboardProgress,
    DashboardResponse,
    DiscoveryItemResponse,
    OpportunityResponse,
    WalletSummaryResponse,
)


def _clean_sections(sections: list[str] | None) -> list[str]:
    available = {section["id"] for section in content.DASHBOARD_SECTIONS}
    cleaned = [section for section in (sections or []) if section in available]
    return cleaned or list(content.DEFAULT_DASHBOARD_SECTIONS)


def get_sections(db: Session, user_id: UUID) -> list[str]:
    pref = db.get(DashboardPreference, user_id)
    return _clean_sections(pref.sections if pref else None)


def set_sections(db: Session, user_id: UUID, sections: list[str]) -> DashboardPreferenceResponse:
    cleaned = _clean_sections(sections)
    pref = db.get(DashboardPreference, user_id)
    if pref is None:
        pref = DashboardPreference(user_id=user_id, sections=cleaned)
        db.add(pref)
    else:
        pref.sections = cleaned
    db.commit()
    return DashboardPreferenceResponse(sections=cleaned)


def saved_ids(db: Session, user_id: UUID, kind: str | None = None) -> set[str]:
    query = select(SavedItem.item_id).where(SavedItem.user_id == user_id)
    if kind:
        query = query.where(SavedItem.kind == kind)
    return set(db.scalars(query).all())


def _discovery_payload(item: dict, saved: set[str]) -> DiscoveryItemResponse:
    return DiscoveryItemResponse(**item, saved=item["id"] in saved)


def _opportunity_payload(item: dict, saved: set[str]) -> OpportunityResponse:
    return OpportunityResponse(**item, saved=item["id"] in saved)


def discovery_list(
    db: Session,
    user_id: UUID,
    *,
    category: str | None = None,
    query: str = "",
    city: str | None = None,
    featured: bool | None = None,
) -> list[DiscoveryItemResponse]:
    saved = saved_ids(db, user_id, "discovery")
    items = content.discovery_items(
        category=category, query=query, city=city, featured=featured
    )
    return [_discovery_payload(item, saved) for item in items]


def opportunity_list(
    db: Session,
    user_id: UUID,
    *,
    type: str | None = None,
    query: str = "",
) -> list[OpportunityResponse]:
    saved = saved_ids(db, user_id, "opportunity")
    items = content.opportunities(type=type, query=query)
    return [_opportunity_payload(item, saved) for item in items]


def _month_bounds(today: date) -> tuple[date, date]:
    start = today.replace(day=1)
    if start.month == 12:
        return start, date(start.year + 1, 1, 1)
    return start, date(start.year, start.month + 1, 1)


def wallet_summary(db: Session, user_id: UUID) -> WalletSummaryResponse:
    today = date.today()
    month_start, next_month = _month_bounds(today)
    month_key = f"{month_start.year:04d}-{month_start.month:02d}"
    month_label = month_start.strftime("%B %Y")

    transactions = list(
        db.scalars(
            select(WalletTransaction)
            .where(WalletTransaction.user_id == user_id)
            .order_by(WalletTransaction.occurred_on.desc(), WalletTransaction.created_at.desc())
        ).all()
    )
    month_transactions = [
        tx for tx in transactions if month_start <= tx.occurred_on < next_month
    ]
    budgets = list(
        db.scalars(
            select(WalletBudget)
            .where(WalletBudget.user_id == user_id)
            .order_by(WalletBudget.category.asc())
        ).all()
    )
    goals = list(
        db.scalars(
            select(WalletGoal)
            .where(WalletGoal.user_id == user_id)
            .order_by(WalletGoal.created_at.asc())
        ).all()
    )
    subscriptions = list(
        db.scalars(
            select(WalletSubscription)
            .where(WalletSubscription.user_id == user_id)
            .order_by(WalletSubscription.created_at.asc())
        ).all()
    )
    bills = list(
        db.scalars(
            select(WalletBill)
            .where(WalletBill.user_id == user_id)
            .order_by(WalletBill.due_on.asc(), WalletBill.created_at.asc())
        ).all()
    )

    income_cents = sum(tx.amount_cents for tx in month_transactions if tx.kind == "income")
    expense_cents = sum(tx.amount_cents for tx in month_transactions if tx.kind == "expense")
    budget_map = {budget.category: budget.limit_cents for budget in budgets}
    spend_by_category: dict[str, int] = defaultdict(int)
    for tx in month_transactions:
        if tx.kind == "expense":
            spend_by_category[tx.category] += tx.amount_cents

    categories = sorted(
        {
            *budget_map.keys(),
            *spend_by_category.keys(),
        }
    )
    category_rows = [
        CategorySpend(
            category=category,
            spent_cents=spend_by_category.get(category, 0),
            budget_cents=budget_map.get(category, 0),
        )
        for category in categories
        if spend_by_category.get(category, 0) or budget_map.get(category, 0)
    ]
    budget_total = sum(budget_map.values())
    saved_cents = sum(goal.saved_cents for goal in goals)
    goals_target = sum(goal.target_cents for goal in goals)
    subscription_monthly = sum(
        sub.amount_cents if sub.cycle == "monthly" else round(sub.amount_cents / 12)
        for sub in subscriptions
        if sub.active
    )
    upcoming_bills = [
        bill
        for bill in bills
        if not bill.paid and bill.due_on >= today - timedelta(days=30)
    ]

    return WalletSummaryResponse(
        month=month_key,
        month_label=month_label,
        income_cents=income_cents,
        expense_cents=expense_cents,
        budget_total_cents=budget_total,
        budget_left_cents=(budget_total - expense_cents) if budget_total else 0,
        saved_cents=saved_cents,
        goals_target_cents=goals_target,
        subscription_monthly_cents=subscription_monthly,
        categories=category_rows,
        recent_transactions=transactions[:8],
        budgets=budgets,
        goals=goals,
        subscriptions=subscriptions,
        bills=bills,
        upcoming_bills=upcoming_bills,
    )


def _greeting(hour: int) -> str:
    if hour < 12:
        return "Good morning"
    if hour < 18:
        return "Good afternoon"
    return "Good evening"


def dashboard(db: Session, user: User) -> DashboardResponse:
    summary = wallet_summary(db, user.id)
    today = date.today()
    saved = saved_ids(db, user.id)
    by_id = {item["id"]: item for item in content.DISCOVERY_ITEMS}
    discover_picks = [
        by_id[item_id]
        for item_id in ("table-mountain", "first-thursdays-cape-town", "wolfgat")
        if item_id in by_id
    ]
    explore_picks = [
        by_id[item_id]
        for item_id in ("kalk-bay-books", "bourkes-luck-potholes", "first-thursdays-cape-town", "mungo")
        if item_id in by_id
    ]
    explore_items = [_discovery_payload(item, saved) for item in explore_picks]
    discover_items = [_discovery_payload(item, saved) for item in discover_picks]
    opportunity_items = [
        _opportunity_payload(item, saved) for item in content.opportunities()[:3]
    ]
    event_items = [
        _discovery_payload(item, saved) for item in content.upcoming_events(limit=3)
    ]
    first_name = user.display_name.split()[0] if user.display_name else user.username
    active_goal = next(
        (goal for goal in summary.goals if goal.saved_cents < goal.target_cents),
        summary.goals[0] if summary.goals else None,
    )
    achievements: list[str] = []
    if summary.budgets:
        achievements.append("Budget set")
    if summary.goals:
        achievements.append("Goal in motion")
    if len(saved) >= 3:
        achievements.append("Curator")
    elif saved:
        achievements.append("First save")
    if summary.saved_cents >= 50_000:
        achievements.append("R500 saved")
    elif summary.saved_cents > 0:
        achievements.append("Saving steadily")
    if summary.expense_cents > 0:
        achievements.append("Tracking expenses")
    if not achievements:
        achievements.append("Fresh start")

    sections = get_sections(db, user.id)
    return DashboardResponse(
        greeting=_greeting(datetime.now().hour),
        first_name=first_name,
        date=today.isoformat(),
        date_label=today.strftime("%A, %d %B %Y"),
        sections=sections,
        available_sections=content.DASHBOARD_SECTIONS,
        wallet=summary,
        day=DashboardDay(bills=summary.upcoming_bills[:3], events=event_items),
        discover=discover_items,
        opportunities=opportunity_items,
        quiz=content.quiz_for_today(),
        challenge=content.challenge_for_today(),
        progress=DashboardProgress(
            budget_total_cents=summary.budget_total_cents,
            budget_spent_cents=summary.expense_cents,
            saved_cents=summary.saved_cents,
            goals_target_cents=summary.goals_target_cents,
            saved_count=len(saved),
            active_goal=active_goal,
            achievements=achievements,
        ),
        explore=explore_items,
        saved_ids=sorted(saved),
    )
