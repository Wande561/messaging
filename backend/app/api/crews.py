from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_same_origin
from app.db.session import get_db
from app.models import User
from app.schemas.crew import (
    AuxReactionRequest,
    AuxShareRequest,
    AuxTodayResponse,
    BucketItemCreateRequest,
    BucketItemResponse,
    CrewCreateRequest,
    CrewDetailResponse,
    CrewMemberAddRequest,
    CrewSummaryResponse,
    CrewUpdateRequest,
    MilestoneCreateRequest,
    MilestoneResponse,
    PlanCreateRequest,
    PlanResponse,
    PlanUpdateRequest,
    PollCreateRequest,
    PollResponse,
    PollVoteRequest,
    PotEntryCreateRequest,
    PotSummaryResponse,
    RecapResponse,
    ReelItemCreateRequest,
    ReelItemResponse,
    RsvpRequest,
    TraditionCreateRequest,
    TraditionResponse,
)
from app.services import crews as service

router = APIRouter(prefix="/api/crews", tags=["crews"], dependencies=[Depends(require_same_origin)])


@router.get("", response_model=list[CrewSummaryResponse])
def list_crews(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_crews(db, user.id)


@router.post("", response_model=CrewDetailResponse, status_code=status.HTTP_201_CREATED)
def create_crew(payload: CrewCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.create_crew(db, user, payload)


@router.get("/{crew_id}", response_model=CrewDetailResponse)
def get_crew(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.crew_detail(db, crew_id, user.id)


@router.patch("/{crew_id}", response_model=CrewDetailResponse)
def update_crew(crew_id: UUID, payload: CrewUpdateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.update_crew(db, crew_id, user.id, payload)


@router.delete("/{crew_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_crew(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    service.delete_crew(db, crew_id, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{crew_id}/members", response_model=CrewDetailResponse)
def add_member(crew_id: UUID, payload: CrewMemberAddRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.add_member(db, crew_id, user.id, payload.user_id)


@router.delete("/{crew_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(crew_id: UUID, member_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    service.remove_member(db, crew_id, user.id, member_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{crew_id}/plans", response_model=list[PlanResponse])
def list_plans(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_plans(db, crew_id, user.id)


@router.post("/{crew_id}/plans", response_model=PlanResponse, status_code=status.HTTP_201_CREATED)
def create_plan(crew_id: UUID, payload: PlanCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.create_plan(db, crew_id, user.id, payload)


@router.patch("/{crew_id}/plans/{plan_id}", response_model=PlanResponse)
def update_plan(crew_id: UUID, plan_id: UUID, payload: PlanUpdateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.update_plan(db, crew_id, plan_id, user.id, payload)


@router.delete("/{crew_id}/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan(crew_id: UUID, plan_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    service.delete_plan(db, crew_id, plan_id, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{crew_id}/plans/{plan_id}/rsvp", response_model=PlanResponse)
def rsvp(crew_id: UUID, plan_id: UUID, payload: RsvpRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.rsvp(db, crew_id, plan_id, user.id, payload.status)


@router.get("/{crew_id}/pot", response_model=PotSummaryResponse)
def pot(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.pot_summary(db, crew_id, user.id)


@router.post("/{crew_id}/pot", response_model=PotSummaryResponse, status_code=status.HTTP_201_CREATED)
def add_pot(crew_id: UUID, payload: PotEntryCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.add_pot_entry(
        db, crew_id, user.id, payload.kind, payload.amount_cents, payload.note, payload.occurred_on
    )


@router.get("/{crew_id}/reel", response_model=list[ReelItemResponse])
def list_reel(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_reel(db, crew_id, user.id)


@router.post("/{crew_id}/reel", response_model=ReelItemResponse, status_code=status.HTTP_201_CREATED)
def add_reel(crew_id: UUID, payload: ReelItemCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.add_reel_item(db, crew_id, user.id, payload.text, payload.attachment_id)


@router.get("/{crew_id}/bucket", response_model=list[BucketItemResponse])
def list_bucket(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_bucket(db, crew_id, user.id)


@router.post("/{crew_id}/bucket", response_model=BucketItemResponse, status_code=status.HTTP_201_CREATED)
def add_bucket(crew_id: UUID, payload: BucketItemCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.add_bucket_item(db, crew_id, user.id, payload.title)


@router.patch("/{crew_id}/bucket/{item_id}", response_model=BucketItemResponse)
def toggle_bucket(crew_id: UUID, item_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.toggle_bucket_item(db, crew_id, item_id, user.id)


@router.delete("/{crew_id}/bucket/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_bucket(crew_id: UUID, item_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    service.delete_bucket_item(db, crew_id, item_id, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{crew_id}/polls", response_model=list[PollResponse])
def list_polls(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_polls(db, crew_id, user.id)


@router.post("/{crew_id}/polls", response_model=PollResponse, status_code=status.HTTP_201_CREATED)
def create_poll(crew_id: UUID, payload: PollCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.create_poll(db, crew_id, user.id, payload.question, payload.options)


@router.post("/{crew_id}/polls/{poll_id}/vote", response_model=PollResponse)
def vote_poll(crew_id: UUID, poll_id: UUID, payload: PollVoteRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.vote_poll(db, crew_id, poll_id, user.id, payload.option_index)


@router.get("/{crew_id}/milestones", response_model=list[MilestoneResponse])
def list_milestones(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_milestones(db, crew_id, user.id)


@router.post("/{crew_id}/milestones", response_model=MilestoneResponse, status_code=status.HTTP_201_CREATED)
def add_milestone(crew_id: UUID, payload: MilestoneCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.add_milestone(db, crew_id, user.id, payload.title, payload.note, payload.achieved_on)


@router.get("/{crew_id}/traditions", response_model=list[TraditionResponse])
def list_traditions(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_traditions(db, crew_id, user.id)


@router.post("/{crew_id}/traditions", response_model=TraditionResponse, status_code=status.HTTP_201_CREATED)
def add_tradition(crew_id: UUID, payload: TraditionCreateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.add_tradition(db, crew_id, user.id, payload.title, payload.cadence, payload.next_on)


@router.get("/{crew_id}/aux", response_model=AuxTodayResponse)
def aux(crew_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user), day: date | None = None):
    return service.aux_today(db, crew_id, user.id, day)


@router.post("/{crew_id}/aux", response_model=AuxTodayResponse, status_code=status.HTTP_201_CREATED)
def share_aux(crew_id: UUID, payload: AuxShareRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.share_aux(db, crew_id, user.id, payload)


@router.post("/{crew_id}/aux/{entry_id}/react", response_model=AuxTodayResponse)
def react_aux(crew_id: UUID, entry_id: UUID, payload: AuxReactionRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.react_aux(db, crew_id, entry_id, user.id, payload.emoji)


@router.get("/{crew_id}/recap", response_model=RecapResponse)
def recap(crew_id: UUID, month: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.recap(db, crew_id, user.id, month)
