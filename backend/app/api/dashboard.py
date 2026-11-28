from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_same_origin
from app.db.session import get_db
from app.models import User
from app.schemas.engage import (
    DashboardPreferenceResponse,
    DashboardResponse,
    DashboardSectionsUpdate,
)
from app.services.engage import dashboard, get_sections, set_sections

router = APIRouter(
    prefix="/api/dashboard", tags=["dashboard"], dependencies=[Depends(require_same_origin)]
)


@router.get("", response_model=DashboardResponse)
def get_dashboard(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DashboardResponse:
    return dashboard(db, user)


@router.get("/preferences", response_model=DashboardPreferenceResponse)
def get_dashboard_preferences(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DashboardPreferenceResponse:
    return DashboardPreferenceResponse(sections=get_sections(db, user.id))


@router.patch("/preferences", response_model=DashboardPreferenceResponse)
def update_dashboard_preferences(
    payload: DashboardSectionsUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DashboardPreferenceResponse:
    return set_sections(db, user.id, payload.sections)
