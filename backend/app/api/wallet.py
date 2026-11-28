from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_same_origin
from app.db.session import get_db
from app.models import (
    User,
    WalletBill,
    WalletBudget,
    WalletGoal,
    WalletSubscription,
    WalletTransaction,
)
from app.schemas.engage import (
    WalletBillCreate,
    WalletBillResponse,
    WalletBillUpdate,
    WalletBudgetCreate,
    WalletBudgetResponse,
    WalletGoalContribute,
    WalletGoalCreate,
    WalletGoalResponse,
    WalletSubscriptionCreate,
    WalletSubscriptionResponse,
    WalletSubscriptionUpdate,
    WalletSummaryResponse,
    WalletTransactionCreate,
    WalletTransactionResponse,
)
from app.services.engage import wallet_summary

router = APIRouter(
    prefix="/api/wallet", tags=["wallet"], dependencies=[Depends(require_same_origin)]
)


def _not_found(what: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{what} not found")


@router.get("/summary", response_model=WalletSummaryResponse)
def get_summary(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletSummaryResponse:
    return wallet_summary(db, user.id)


@router.get("/transactions", response_model=list[WalletTransactionResponse])
def list_transactions(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[WalletTransaction]:
    return list(
        db.scalars(
            select(WalletTransaction)
            .where(WalletTransaction.user_id == user.id)
            .order_by(WalletTransaction.occurred_on.desc(), WalletTransaction.created_at.desc())
            .limit(250)
        ).all()
    )


@router.post(
    "/transactions",
    response_model=WalletTransactionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_transaction(
    payload: WalletTransactionCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletTransaction:
    data = payload.model_dump()
    data["category"] = (data["category"] or "Other").strip() or "Other"
    data["description"] = (data["description"] or "").strip()
    transaction = WalletTransaction(user_id=user.id, **data)
    db.add(transaction)
    db.commit()
    db.refresh(transaction)
    return transaction


@router.delete("/transactions/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    transaction_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    transaction = db.scalar(
        select(WalletTransaction).where(
            WalletTransaction.id == transaction_id, WalletTransaction.user_id == user.id
        )
    )
    if transaction is None:
        raise _not_found("Transaction")
    db.delete(transaction)
    db.commit()


@router.get("/budgets", response_model=list[WalletBudgetResponse])
def list_budgets(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[WalletBudget]:
    return list(
        db.scalars(
            select(WalletBudget)
            .where(WalletBudget.user_id == user.id)
            .order_by(WalletBudget.category.asc())
        ).all()
    )


@router.post("/budgets", response_model=WalletBudgetResponse, status_code=status.HTTP_201_CREATED)
def upsert_budget(
    payload: WalletBudgetCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletBudget:
    category = payload.category.strip() or "Other"
    budget = db.scalar(
        select(WalletBudget).where(
            WalletBudget.user_id == user.id, WalletBudget.category == category
        )
    )
    if budget is None:
        budget = WalletBudget(user_id=user.id, category=category, limit_cents=payload.limit_cents)
        db.add(budget)
    else:
        budget.limit_cents = payload.limit_cents
    db.commit()
    db.refresh(budget)
    return budget


@router.delete("/budgets/{budget_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_budget(
    budget_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    budget = db.scalar(
        select(WalletBudget).where(WalletBudget.id == budget_id, WalletBudget.user_id == user.id)
    )
    if budget is None:
        raise _not_found("Budget")
    db.delete(budget)
    db.commit()


@router.get("/goals", response_model=list[WalletGoalResponse])
def list_goals(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[WalletGoal]:
    return list(
        db.scalars(
            select(WalletGoal)
            .where(WalletGoal.user_id == user.id)
            .order_by(WalletGoal.created_at.asc())
        ).all()
    )


@router.post("/goals", response_model=WalletGoalResponse, status_code=status.HTTP_201_CREATED)
def create_goal(
    payload: WalletGoalCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletGoal:
    goal = WalletGoal(user_id=user.id, **payload.model_dump())
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return goal


@router.post("/goals/{goal_id}/contribute", response_model=WalletGoalResponse)
def contribute_to_goal(
    goal_id: UUID,
    payload: WalletGoalContribute,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletGoal:
    goal = db.scalar(
        select(WalletGoal).where(WalletGoal.id == goal_id, WalletGoal.user_id == user.id)
    )
    if goal is None:
        raise _not_found("Goal")
    goal.saved_cents = min(goal.target_cents, goal.saved_cents + payload.amount_cents)
    db.commit()
    db.refresh(goal)
    return goal


@router.delete("/goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(
    goal_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    goal = db.scalar(
        select(WalletGoal).where(WalletGoal.id == goal_id, WalletGoal.user_id == user.id)
    )
    if goal is None:
        raise _not_found("Goal")
    db.delete(goal)
    db.commit()


@router.get("/subscriptions", response_model=list[WalletSubscriptionResponse])
def list_subscriptions(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[WalletSubscription]:
    return list(
        db.scalars(
            select(WalletSubscription)
            .where(WalletSubscription.user_id == user.id)
            .order_by(WalletSubscription.created_at.asc())
        ).all()
    )


@router.post(
    "/subscriptions",
    response_model=WalletSubscriptionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_subscription(
    payload: WalletSubscriptionCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletSubscription:
    subscription = WalletSubscription(user_id=user.id, **payload.model_dump())
    db.add(subscription)
    db.commit()
    db.refresh(subscription)
    return subscription


@router.patch("/subscriptions/{subscription_id}", response_model=WalletSubscriptionResponse)
def update_subscription(
    subscription_id: UUID,
    payload: WalletSubscriptionUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletSubscription:
    subscription = db.scalar(
        select(WalletSubscription).where(
            WalletSubscription.id == subscription_id, WalletSubscription.user_id == user.id
        )
    )
    if subscription is None:
        raise _not_found("Subscription")
    subscription.active = payload.active
    db.commit()
    db.refresh(subscription)
    return subscription


@router.delete("/subscriptions/{subscription_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subscription(
    subscription_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    subscription = db.scalar(
        select(WalletSubscription).where(
            WalletSubscription.id == subscription_id, WalletSubscription.user_id == user.id
        )
    )
    if subscription is None:
        raise _not_found("Subscription")
    db.delete(subscription)
    db.commit()


@router.get("/bills", response_model=list[WalletBillResponse])
def list_bills(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[WalletBill]:
    return list(
        db.scalars(
            select(WalletBill)
            .where(WalletBill.user_id == user.id)
            .order_by(WalletBill.due_on.asc(), WalletBill.created_at.asc())
        ).all()
    )


@router.post("/bills", response_model=WalletBillResponse, status_code=status.HTTP_201_CREATED)
def create_bill(
    payload: WalletBillCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletBill:
    bill = WalletBill(user_id=user.id, **payload.model_dump())
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill


@router.patch("/bills/{bill_id}", response_model=WalletBillResponse)
def update_bill(
    bill_id: UUID,
    payload: WalletBillUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WalletBill:
    bill = db.scalar(
        select(WalletBill).where(WalletBill.id == bill_id, WalletBill.user_id == user.id)
    )
    if bill is None:
        raise _not_found("Bill")
    bill.paid = payload.paid
    db.commit()
    db.refresh(bill)
    return bill


@router.delete("/bills/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_bill(
    bill_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    bill = db.scalar(
        select(WalletBill).where(WalletBill.id == bill_id, WalletBill.user_id == user.id)
    )
    if bill is None:
        raise _not_found("Bill")
    db.delete(bill)
    db.commit()
