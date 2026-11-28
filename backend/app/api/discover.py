from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import content
from app.auth.dependencies import get_current_user, require_same_origin
from app.db.session import get_db
from app.models import SavedItem, User
from app.schemas.engage import (
    DiscoveryListResponse,
    OpportunityListResponse,
    SavedItemRequest,
    SavedItemResponse,
)
from app.services.engage import discovery_list, opportunity_list, saved_ids

router = APIRouter(tags=["discover"], dependencies=[Depends(require_same_origin)])


@router.get("/api/discover", response_model=DiscoveryListResponse)
def get_discovery(
    category: str | None = Query(default=None, max_length=40),
    q: str = Query(default="", max_length=120),
    city: str | None = Query(default=None, max_length=80),
    featured: bool | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DiscoveryListResponse:
    items = discovery_list(
        db, user.id, category=category, query=q, city=city, featured=featured
    )
    return DiscoveryListResponse(
        items=items,
        categories=content.DISCOVERY_CATEGORIES,
        cities=content.cities(),
        saved_ids=sorted(saved_ids(db, user.id, "discovery")),
    )


@router.get("/api/opportunities", response_model=OpportunityListResponse)
def get_opportunities(
    type: str | None = Query(default=None, max_length=30),
    q: str = Query(default="", max_length=120),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> OpportunityListResponse:
    return OpportunityListResponse(
        items=opportunity_list(db, user.id, type=type, query=q),
        saved_ids=sorted(saved_ids(db, user.id, "opportunity")),
    )


@router.post("/api/saved-items", response_model=SavedItemResponse)
def save_item(
    payload: SavedItemRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SavedItemResponse:
    valid_ids = {item["id"] for item in content.DISCOVERY_ITEMS}
    if payload.kind == "opportunity":
        valid_ids = {item["id"] for item in content.OPPORTUNITIES}
    if payload.item_id not in valid_ids:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")

    existing = db.scalar(
        select(SavedItem).where(
            SavedItem.user_id == user.id,
            SavedItem.kind == payload.kind,
            SavedItem.item_id == payload.item_id,
        )
    )
    if existing is None:
        db.add(SavedItem(user_id=user.id, kind=payload.kind, item_id=payload.item_id))
        db.commit()
    return SavedItemResponse(item_id=payload.item_id, kind=payload.kind, saved=True)


@router.delete("/api/saved-items/{kind}/{item_id}", response_model=SavedItemResponse)
def unsave_item(
    kind: str,
    item_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SavedItemResponse:
    if kind not in {"discovery", "opportunity"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")
    existing = db.scalar(
        select(SavedItem).where(
            SavedItem.user_id == user.id,
            SavedItem.kind == kind,
            SavedItem.item_id == item_id,
        )
    )
    if existing is not None:
        db.delete(existing)
        db.commit()
    return SavedItemResponse(item_id=item_id, kind=kind, saved=False)
