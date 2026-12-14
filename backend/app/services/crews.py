from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.models import (
    Attachment,
    Conversation,
    ConversationParticipant,
    Crew,
    CrewAuxEntry,
    CrewAuxReaction,
    CrewBucketItem,
    CrewMember,
    CrewMilestone,
    CrewPlan,
    CrewPlanAttendee,
    CrewPoll,
    CrewPollVote,
    CrewPotEntry,
    CrewReelItem,
    CrewTradition,
    User,
)
from app.schemas.crew import (
    AUX_EMOJIS,
    AuxEntryResponse,
    AuxReactionResponse,
    AuxShareRequest,
    AuxTodayResponse,
    BucketItemResponse,
    CrewCreateRequest,
    CrewDetailResponse,
    CrewMemberResponse,
    CrewSummaryResponse,
    CrewUpdateRequest,
    MilestoneResponse,
    PlanAttendeeResponse,
    PlanCreateRequest,
    PlanResponse,
    PlanUpdateRequest,
    PollResponse,
    PotEntryResponse,
    PotSummaryResponse,
    RecapResponse,
    ReelItemResponse,
    TraditionResponse,
)

NOT_FOUND = "Crew not found"
FORBIDDEN = "You do not have access to this crew"


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def _member(db: Session, crew_id: UUID, user_id: UUID) -> CrewMember:
    row = db.scalar(
        select(CrewMember).where(CrewMember.crew_id == crew_id, CrewMember.user_id == user_id)
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    return row


def get_crew(db: Session, crew_id: UUID, user_id: UUID) -> tuple[Crew, CrewMember]:
    crew = db.get(Crew, crew_id)
    if crew is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    return crew, _member(db, crew_id, user_id)


def crew_members(db: Session, crew_id: UUID) -> list[tuple[User, CrewMember]]:
    rows = db.execute(
        select(User, CrewMember)
        .join(CrewMember, CrewMember.user_id == User.id)
        .where(CrewMember.crew_id == crew_id)
        .order_by(CrewMember.joined_at, User.display_name)
    ).all()
    return [(user, member) for user, member in rows]


def _member_response(user: User, member: CrewMember) -> CrewMemberResponse:
    return CrewMemberResponse(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        role=member.role,
        joined_at=member.joined_at,
    )


def _count_members(db: Session, crew_id: UUID) -> int:
    return int(
        db.scalar(select(func.count()).select_from(CrewMember).where(CrewMember.crew_id == crew_id)) or 0
    )


def _summary(db: Session, crew: Crew, member: CrewMember) -> CrewSummaryResponse:
    return CrewSummaryResponse(
        id=crew.id,
        name=crew.name,
        description=crew.description,
        emoji=crew.emoji,
        color=crew.color,
        avatar_url=(
            f"/api/attachments/{crew.avatar_attachment_id}"
            if crew.avatar_attachment_id
            else None
        ),
        member_count=_count_members(db, crew.id),
        role=member.role,
        conversation_id=crew.conversation_id,
        created_at=crew.created_at,
    )


def crew_detail(db: Session, crew_id: UUID, user_id: UUID) -> CrewDetailResponse:
    crew, membership = get_crew(db, crew_id, user_id)
    members = [_member_response(user, member) for user, member in crew_members(db, crew.id)]
    return CrewDetailResponse(
        **_summary(db, crew, membership).model_dump(),
        created_by=crew.created_by,
        members=members,
    )


def list_crews(db: Session, user_id: UUID) -> list[CrewSummaryResponse]:
    rows = db.execute(
        select(Crew, CrewMember)
        .join(CrewMember, CrewMember.crew_id == Crew.id)
        .where(CrewMember.user_id == user_id)
        .order_by(Crew.created_at.desc())
    ).all()
    return [_summary(db, crew, member) for crew, member in rows]


def create_crew(db: Session, user: User, payload: CrewCreateRequest) -> CrewDetailResponse:
    member_ids: list[UUID] = []
    for candidate in [user.id, *payload.member_ids]:
        if candidate not in member_ids:
            member_ids.append(candidate)
    users = db.scalars(
        select(User).where(User.id.in_(member_ids), User.deleted_at.is_(None))
    ).all()
    if len(users) != len(member_ids):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="One or more members were not found")

    avatar_attachment = None
    if payload.avatar_attachment_id is not None:
        avatar_attachment = db.get(Attachment, payload.avatar_attachment_id)
        if (
            avatar_attachment is None
            or avatar_attachment.uploader_id != user.id
            or avatar_attachment.message_id is not None
            or avatar_attachment.kind != "image"
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="That crew picture is not available",
            )

    conversation = Conversation(kind="group", title=payload.name.strip())
    db.add(conversation)
    db.flush()
    for member_id in member_ids:
        db.add(ConversationParticipant(conversation_id=conversation.id, user_id=member_id, role="member"))

    crew = Crew(
        name=payload.name.strip(),
        description=(payload.description or "").strip() or None,
        emoji=payload.emoji or "🫂",
        color=payload.color or "sage",
        avatar_attachment_id=avatar_attachment.id if avatar_attachment else None,
        created_by=user.id,
        conversation_id=conversation.id,
    )
    db.add(crew)
    db.flush()
    for member_id in member_ids:
        db.add(
            CrewMember(
                crew_id=crew.id,
                user_id=member_id,
                role="owner" if member_id == user.id else "member",
            )
        )
    db.commit()
    db.refresh(crew)
    return crew_detail(db, crew.id, user.id)


def update_crew(db: Session, crew_id: UUID, user_id: UUID, payload: CrewUpdateRequest) -> CrewDetailResponse:
    crew, membership = get_crew(db, crew_id, user_id)
    if membership.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the crew owner can edit the crew")
    if payload.name is not None:
        crew.name = payload.name.strip()
        if crew.conversation_id:
            conversation = db.get(Conversation, crew.conversation_id)
            if conversation:
                conversation.title = crew.name
    if payload.description is not None:
        crew.description = payload.description.strip() or None
    if payload.emoji is not None:
        crew.emoji = payload.emoji
    if payload.color is not None:
        crew.color = payload.color
    if payload.avatar_attachment_id is not None:
        attachment = db.get(Attachment, payload.avatar_attachment_id)
        if (
            attachment is None
            or attachment.uploader_id != user_id
            or attachment.message_id is not None
            or attachment.kind != "image"
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="That crew picture is not available",
            )
        crew.avatar_attachment_id = attachment.id
    db.commit()
    return crew_detail(db, crew_id, user_id)


def delete_crew(db: Session, crew_id: UUID, user_id: UUID) -> None:
    crew, membership = get_crew(db, crew_id, user_id)
    if membership.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the crew owner can delete the crew")
    db.delete(crew)
    db.commit()


def add_member(db: Session, crew_id: UUID, user_id: UUID, member_id: UUID) -> CrewDetailResponse:
    crew, membership = get_crew(db, crew_id, user_id)
    if membership.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the crew owner can add members")
    user = db.get(User, member_id)
    if user is None or user.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    existing = db.scalar(select(CrewMember).where(CrewMember.crew_id == crew_id, CrewMember.user_id == member_id))
    if existing is None:
        db.add(CrewMember(crew_id=crew_id, user_id=member_id, role="member"))
        if crew.conversation_id:
            participant = db.scalar(
                select(ConversationParticipant).where(
                    ConversationParticipant.conversation_id == crew.conversation_id,
                    ConversationParticipant.user_id == member_id,
                )
            )
            if participant is None:
                db.add(ConversationParticipant(conversation_id=crew.conversation_id, user_id=member_id, role="member"))
        db.commit()
    return crew_detail(db, crew_id, user_id)


def remove_member(db: Session, crew_id: UUID, user_id: UUID, member_id: UUID) -> None:
    crew, membership = get_crew(db, crew_id, user_id)
    if member_id != user_id and membership.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the crew owner can remove members")
    target = db.scalar(select(CrewMember).where(CrewMember.crew_id == crew_id, CrewMember.user_id == member_id))
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    if target.role == "owner" and member_id == user_id:
        remaining = db.scalars(
            select(CrewMember)
            .where(CrewMember.crew_id == crew_id, CrewMember.user_id != member_id)
            .order_by(CrewMember.joined_at, CrewMember.user_id)
        ).all()
        if not remaining:
            db.delete(crew)
            db.commit()
            return
        remaining[0].role = "owner"
    db.delete(target)
    if crew.conversation_id:
        participant = db.scalar(
            select(ConversationParticipant).where(
                ConversationParticipant.conversation_id == crew.conversation_id,
                ConversationParticipant.user_id == member_id,
            )
        )
        if participant:
            db.delete(participant)
    db.commit()


# Plans ---------------------------------------------------------------------

def _attendee_rows(db: Session, plan_id: UUID) -> list[tuple[User, CrewPlanAttendee]]:
    return list(
        db.execute(
            select(User, CrewPlanAttendee)
            .join(CrewPlanAttendee, CrewPlanAttendee.user_id == User.id)
            .where(CrewPlanAttendee.plan_id == plan_id)
            .order_by(User.display_name)
        ).all()
    )


def _plan_response(db: Session, plan: CrewPlan, viewer_id: UUID) -> PlanResponse:
    rows = _attendee_rows(db, plan.id)
    attendees = [
        PlanAttendeeResponse(
            id=user.id, display_name=user.display_name, avatar_url=user.avatar_url, status=att.status
        )
        for user, att in rows
    ]
    my_status = next((att.status for user, att in rows if user.id == viewer_id), None)
    return PlanResponse(
        id=plan.id,
        title=plan.title,
        description=plan.description,
        starts_at=plan.starts_at,
        location=plan.location,
        status=plan.status,
        created_by=plan.created_by,
        created_at=plan.created_at,
        attendees=attendees,
        my_status=my_status,
        going_count=sum(1 for item in attendees if item.status == "going"),
        maybe_count=sum(1 for item in attendees if item.status == "maybe"),
        out_count=sum(1 for item in attendees if item.status == "out"),
    )


def list_plans(db: Session, crew_id: UUID, user_id: UUID) -> list[PlanResponse]:
    get_crew(db, crew_id, user_id)
    plans = db.scalars(select(CrewPlan).where(CrewPlan.crew_id == crew_id).order_by(CrewPlan.created_at.desc())).all()
    return [_plan_response(db, plan, user_id) for plan in plans]


def create_plan(db: Session, crew_id: UUID, user_id: UUID, payload: PlanCreateRequest) -> PlanResponse:
    get_crew(db, crew_id, user_id)
    plan = CrewPlan(
        crew_id=crew_id,
        title=payload.title.strip(),
        description=(payload.description or "").strip() or None,
        starts_at=payload.starts_at,
        location=(payload.location or "").strip() or None,
        status=payload.status,
        created_by=user_id,
    )
    db.add(plan)
    db.flush()
    db.add(CrewPlanAttendee(plan_id=plan.id, user_id=user_id, status="going"))
    db.commit()
    db.refresh(plan)
    return _plan_response(db, plan, user_id)


def update_plan(db: Session, crew_id: UUID, plan_id: UUID, user_id: UUID, payload: PlanUpdateRequest) -> PlanResponse:
    crew, membership = get_crew(db, crew_id, user_id)
    plan = db.get(CrewPlan, plan_id)
    if plan is None or plan.crew_id != crew_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")
    if plan.created_by != user_id and membership.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You cannot edit this plan")
    if payload.title is not None:
        plan.title = payload.title.strip()
    if payload.description is not None:
        plan.description = payload.description.strip() or None
    if "starts_at" in payload.model_fields_set:
        plan.starts_at = payload.starts_at
    if payload.location is not None:
        plan.location = payload.location.strip() or None
    if payload.status is not None:
        plan.status = payload.status
    db.commit()
    return _plan_response(db, plan, user_id)


def delete_plan(db: Session, crew_id: UUID, plan_id: UUID, user_id: UUID) -> None:
    crew, membership = get_crew(db, crew_id, user_id)
    plan = db.get(CrewPlan, plan_id)
    if plan is None or plan.crew_id != crew_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")
    if plan.created_by != user_id and membership.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You cannot delete this plan")
    db.delete(plan)
    db.commit()


def rsvp(db: Session, crew_id: UUID, plan_id: UUID, user_id: UUID, status_value: str) -> PlanResponse:
    get_crew(db, crew_id, user_id)
    plan = db.get(CrewPlan, plan_id)
    if plan is None or plan.crew_id != crew_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")
    row = db.get(CrewPlanAttendee, (plan_id, user_id))
    if row is None:
        row = CrewPlanAttendee(plan_id=plan_id, user_id=user_id, status=status_value)
        db.add(row)
    else:
        row.status = status_value
    db.commit()
    return _plan_response(db, plan, user_id)


# Pot -----------------------------------------------------------------------

def _pot_rows(db: Session, crew_id: UUID) -> list[tuple[CrewPotEntry, User]]:
    return list(
        db.execute(
            select(CrewPotEntry, User)
            .join(User, User.id == CrewPotEntry.user_id)
            .where(CrewPotEntry.crew_id == crew_id)
            .order_by(CrewPotEntry.occurred_on.desc(), CrewPotEntry.created_at.desc())
        ).all()
    )


def pot_summary(db: Session, crew_id: UUID, user_id: UUID) -> PotSummaryResponse:
    get_crew(db, crew_id, user_id)
    rows = _pot_rows(db, crew_id)
    contributions = sum(row.amount_cents for row, _ in rows if row.kind == "contribution")
    expenses = sum(row.amount_cents for row, _ in rows if row.kind == "expense")
    return PotSummaryResponse(
        contributions_total_cents=contributions,
        expenses_total_cents=expenses,
        balance_cents=contributions - expenses,
        entries=[
            PotEntryResponse(
                id=row.id,
                user_id=row.user_id,
                display_name=user.display_name,
                kind=row.kind,
                amount_cents=row.amount_cents,
                note=row.note,
                occurred_on=row.occurred_on,
                created_at=row.created_at,
            )
            for row, user in rows
        ],
    )


def add_pot_entry(db: Session, crew_id: UUID, user_id: UUID, kind: str, amount_cents: int, note: str, occurred_on: date | None) -> PotSummaryResponse:
    get_crew(db, crew_id, user_id)
    db.add(
        CrewPotEntry(
            crew_id=crew_id,
            user_id=user_id,
            kind=kind,
            amount_cents=amount_cents,
            note=note.strip(),
            occurred_on=occurred_on or date.today(),
        )
    )
    db.commit()
    return pot_summary(db, crew_id, user_id)


# Reel ----------------------------------------------------------------------

def _reel_response(db: Session, item: CrewReelItem, user: User) -> ReelItemResponse:
    return ReelItemResponse(
        id=item.id,
        user_id=item.user_id,
        display_name=user.display_name,
        kind=item.kind,
        text=item.text,
        attachment_url=f"/api/attachments/{item.attachment_id}" if item.attachment_id else None,
        created_at=item.created_at,
    )


def list_reel(db: Session, crew_id: UUID, user_id: UUID) -> list[ReelItemResponse]:
    get_crew(db, crew_id, user_id)
    rows = db.execute(
        select(CrewReelItem, User)
        .join(User, User.id == CrewReelItem.user_id)
        .where(CrewReelItem.crew_id == crew_id)
        .order_by(CrewReelItem.created_at.desc())
    ).all()
    return [_reel_response(db, item, user) for item, user in rows]


def add_reel_item(db: Session, crew_id: UUID, user_id: UUID, text: str | None, attachment_id: UUID | None) -> ReelItemResponse:
    get_crew(db, crew_id, user_id)
    if not (text and text.strip()) and attachment_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Add a note or a photo")
    kind = "note"
    if attachment_id:
        attachment = db.get(Attachment, attachment_id)
        if attachment is None or attachment.uploader_id != user_id or attachment.message_id is not None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Attachment is not available")
        kind = "photo" if attachment.kind == "image" else "file"
    item = CrewReelItem(
        crew_id=crew_id,
        user_id=user_id,
        kind=kind,
        text=(text or "").strip() or None,
        attachment_id=attachment_id,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    user = db.get(User, user_id)
    return _reel_response(db, item, user)


# Bucket list ---------------------------------------------------------------

def list_bucket(db: Session, crew_id: UUID, user_id: UUID) -> list[BucketItemResponse]:
    get_crew(db, crew_id, user_id)
    rows = db.scalars(
        select(CrewBucketItem).where(CrewBucketItem.crew_id == crew_id).order_by(CrewBucketItem.created_at.desc())
    ).all()
    return [
        BucketItemResponse(
            id=row.id, title=row.title, done=row.done, created_by=row.created_by, created_at=row.created_at
        )
        for row in rows
    ]


def add_bucket_item(db: Session, crew_id: UUID, user_id: UUID, title: str) -> BucketItemResponse:
    get_crew(db, crew_id, user_id)
    item = CrewBucketItem(crew_id=crew_id, created_by=user_id, title=title.strip())
    db.add(item)
    db.commit()
    db.refresh(item)
    return BucketItemResponse(
        id=item.id, title=item.title, done=item.done, created_by=item.created_by, created_at=item.created_at
    )


def toggle_bucket_item(db: Session, crew_id: UUID, item_id: UUID, user_id: UUID) -> BucketItemResponse:
    get_crew(db, crew_id, user_id)
    item = db.get(CrewBucketItem, item_id)
    if item is None or item.crew_id != crew_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")
    item.done = not item.done
    db.commit()
    return BucketItemResponse(
        id=item.id, title=item.title, done=item.done, created_by=item.created_by, created_at=item.created_at
    )


def delete_bucket_item(db: Session, crew_id: UUID, item_id: UUID, user_id: UUID) -> None:
    get_crew(db, crew_id, user_id)
    item = db.get(CrewBucketItem, item_id)
    if item is None or item.crew_id != crew_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")
    db.delete(item)
    db.commit()


# Polls ---------------------------------------------------------------------

def _poll_response(db: Session, poll: CrewPoll, viewer_id: UUID) -> PollResponse:
    creator = db.get(User, poll.created_by)
    votes = db.scalars(select(CrewPollVote).where(CrewPollVote.poll_id == poll.id)).all()
    counts = [0] * len(poll.options)
    for vote in votes:
        if 0 <= vote.option_index < len(counts):
            counts[vote.option_index] += 1
    mine = next((vote.option_index for vote in votes if vote.user_id == viewer_id), None)
    return PollResponse(
        id=poll.id,
        question=poll.question,
        options=list(poll.options),
        counts=counts,
        total_votes=len(votes),
        my_vote=mine,
        created_by=poll.created_by,
        created_by_name=creator.display_name if creator else "Someone",
        created_at=poll.created_at,
    )


def list_polls(db: Session, crew_id: UUID, user_id: UUID) -> list[PollResponse]:
    get_crew(db, crew_id, user_id)
    polls = db.scalars(select(CrewPoll).where(CrewPoll.crew_id == crew_id).order_by(CrewPoll.created_at.desc())).all()
    return [_poll_response(db, poll, user_id) for poll in polls]


def create_poll(db: Session, crew_id: UUID, user_id: UUID, question: str, options: list[str]) -> PollResponse:
    get_crew(db, crew_id, user_id)
    cleaned = [option.strip() for option in options if option.strip()]
    if len(cleaned) < 2:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Add at least two options")
    poll = CrewPoll(crew_id=crew_id, created_by=user_id, question=question.strip(), options=cleaned)
    db.add(poll)
    db.commit()
    db.refresh(poll)
    return _poll_response(db, poll, user_id)


def vote_poll(db: Session, crew_id: UUID, poll_id: UUID, user_id: UUID, option_index: int) -> PollResponse:
    get_crew(db, crew_id, user_id)
    poll = db.get(CrewPoll, poll_id)
    if poll is None or poll.crew_id != crew_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Poll not found")
    if not 0 <= option_index < len(poll.options):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid option")
    vote = db.get(CrewPollVote, (poll_id, user_id))
    if vote is None:
        db.add(CrewPollVote(poll_id=poll_id, user_id=user_id, option_index=option_index))
    else:
        vote.option_index = option_index
    db.commit()
    return _poll_response(db, poll, user_id)


# Milestones and traditions -------------------------------------------------

def _milestone_response(item: CrewMilestone) -> MilestoneResponse:
    return MilestoneResponse(
        id=item.id, title=item.title, note=item.note, achieved_on=item.achieved_on, created_at=item.created_at
    )


def list_milestones(db: Session, crew_id: UUID, user_id: UUID) -> list[MilestoneResponse]:
    get_crew(db, crew_id, user_id)
    rows = db.scalars(
        select(CrewMilestone).where(CrewMilestone.crew_id == crew_id).order_by(CrewMilestone.achieved_on.desc())
    ).all()
    return [_milestone_response(row) for row in rows]


def add_milestone(db: Session, crew_id: UUID, user_id: UUID, title: str, note: str | None, achieved_on: date | None) -> MilestoneResponse:
    get_crew(db, crew_id, user_id)
    item = CrewMilestone(
        crew_id=crew_id, title=title.strip(), note=(note or "").strip() or None, achieved_on=achieved_on or date.today()
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _milestone_response(item)


def _tradition_response(item: CrewTradition) -> TraditionResponse:
    return TraditionResponse(
        id=item.id, title=item.title, cadence=item.cadence, next_on=item.next_on, created_at=item.created_at
    )


def list_traditions(db: Session, crew_id: UUID, user_id: UUID) -> list[TraditionResponse]:
    get_crew(db, crew_id, user_id)
    rows = db.scalars(
        select(CrewTradition).where(CrewTradition.crew_id == crew_id).order_by(CrewTradition.created_at.desc())
    ).all()
    return [_tradition_response(row) for row in rows]


def add_tradition(db: Session, crew_id: UUID, user_id: UUID, title: str, cadence: str, next_on: date | None) -> TraditionResponse:
    get_crew(db, crew_id, user_id)
    item = CrewTradition(crew_id=crew_id, title=title.strip(), cadence=cadence, next_on=next_on)
    db.add(item)
    db.commit()
    db.refresh(item)
    return _tradition_response(item)


# Pass the Aux --------------------------------------------------------------

def _aux_response(db: Session, entry: CrewAuxEntry, viewer_id: UUID) -> AuxEntryResponse:
    user = db.get(User, entry.user_id)
    reactions = db.scalars(select(CrewAuxReaction).where(CrewAuxReaction.entry_id == entry.id)).all()
    summary: dict[str, int] = {emoji: 0 for emoji in AUX_EMOJIS}
    mine: set[str] = set()
    for reaction in reactions:
        if reaction.emoji in summary:
            summary[reaction.emoji] += 1
            if reaction.user_id == viewer_id:
                mine.add(reaction.emoji)
    return AuxEntryResponse(
        id=entry.id,
        user_id=entry.user_id,
        user_name=user.display_name if user else "Someone",
        song_title=entry.song_title,
        artist=entry.artist,
        url=entry.url,
        cover_url=entry.cover_url,
        for_date=entry.for_date,
        created_at=entry.created_at,
        reactions=[
            AuxReactionResponse(emoji=emoji, count=summary[emoji], reacted_by_me=emoji in mine)
            for emoji in AUX_EMOJIS
        ],
    )


def _turn(crew_id: UUID, db: Session, day: date) -> tuple[UUID | None, str | None]:
    members = crew_members(db, crew_id)
    if not members:
        return None, None
    index = day.toordinal() % len(members)
    user, _ = members[index]
    return user.id, user.display_name


def aux_today(db: Session, crew_id: UUID, user_id: UUID, day: date | None = None) -> AuxTodayResponse:
    get_crew(db, crew_id, user_id)
    today = day or date.today()
    entry = db.scalar(
        select(CrewAuxEntry).where(CrewAuxEntry.crew_id == crew_id, CrewAuxEntry.for_date == today)
    )
    turn_id, turn_name = _turn(crew_id, db, today)
    week_start = today - timedelta(days=today.weekday())
    week_end = week_start + timedelta(days=7)
    week_entries = db.scalars(
        select(CrewAuxEntry)
        .where(
            CrewAuxEntry.crew_id == crew_id,
            CrewAuxEntry.for_date >= week_start,
            CrewAuxEntry.for_date < week_end,
        )
        .order_by(CrewAuxEntry.for_date)
    ).all()
    month_entries = db.scalars(
        select(CrewAuxEntry)
        .where(
            CrewAuxEntry.crew_id == crew_id,
            CrewAuxEntry.for_date >= today.replace(day=1),
            CrewAuxEntry.for_date <= today,
        )
        .order_by(CrewAuxEntry.for_date)
    ).all()
    artists: list[str] = []
    for item in month_entries:
        if item.artist and item.artist not in artists:
            artists.append(item.artist)
    return AuxTodayResponse(
        entry=_aux_response(db, entry, user_id) if entry else None,
        turn_user_id=turn_id,
        turn_user_name=turn_name,
        is_my_turn=turn_id == user_id,
        playlist=[_aux_response(db, item, user_id) for item in week_entries],
        month_playlist=[_aux_response(db, item, user_id) for item in month_entries],
        month_song_count=len(month_entries),
        month_artists=artists[:4],
    )


def share_aux(db: Session, crew_id: UUID, user_id: UUID, payload: AuxShareRequest) -> AuxTodayResponse:
    get_crew(db, crew_id, user_id)
    today = date.today()
    turn_id, _ = _turn(crew_id, db, today)
    if turn_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="It is not your turn with the aux")
    existing = db.scalar(
        select(CrewAuxEntry).where(CrewAuxEntry.crew_id == crew_id, CrewAuxEntry.for_date == today)
    )
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Today's aux has already been passed")
    entry = CrewAuxEntry(
        crew_id=crew_id,
        user_id=user_id,
        song_title=payload.song_title.strip(),
        artist=payload.artist.strip(),
        url=payload.url.strip(),
        cover_url=(payload.cover_url or "").strip() or None,
        for_date=today,
    )
    db.add(entry)
    db.commit()
    return aux_today(db, crew_id, user_id, today)


def react_aux(db: Session, crew_id: UUID, entry_id: UUID, user_id: UUID, emoji: str) -> AuxTodayResponse:
    get_crew(db, crew_id, user_id)
    if emoji not in AUX_EMOJIS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unknown reaction")
    entry = db.get(CrewAuxEntry, entry_id)
    if entry is None or entry.crew_id != crew_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Song not found")
    existing = db.get(CrewAuxReaction, (entry_id, user_id))
    if existing is None:
        db.add(CrewAuxReaction(entry_id=entry_id, user_id=user_id, emoji=emoji))
    elif existing.emoji == emoji:
        db.delete(existing)
    else:
        existing.emoji = emoji
    db.commit()
    return aux_today(db, crew_id, user_id, entry.for_date if entry.for_date == date.today() else None)


# Recap ---------------------------------------------------------------------

def recap(db: Session, crew_id: UUID, user_id: UUID, month: str | None = None) -> RecapResponse:
    get_crew(db, crew_id, user_id)
    if month:
        try:
            year, month_num = [int(part) for part in month.split("-", 1)]
            start = date(year, month_num, 1)
        except (ValueError, TypeError):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Use YYYY-MM")
    else:
        today = date.today()
        start = today.replace(day=1)
    end = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    plans = db.scalars(
        select(CrewPlan).where(
            CrewPlan.crew_id == crew_id,
            CrewPlan.created_at >= datetime.combine(start, time.min, tzinfo=UTC),
            CrewPlan.created_at < datetime.combine(end, time.min, tzinfo=UTC),
        )
    ).all()
    completed = sum(1 for plan in plans if plan.status == "done")
    pot_rows = db.scalars(
        select(CrewPotEntry).where(CrewPotEntry.crew_id == crew_id, CrewPotEntry.occurred_on >= start, CrewPotEntry.occurred_on < end)
    ).all()
    reel_count = int(
        db.scalar(
            select(func.count())
            .select_from(CrewReelItem)
            .where(
                CrewReelItem.crew_id == crew_id,
                CrewReelItem.created_at >= datetime.combine(start, time.min, tzinfo=UTC),
                CrewReelItem.created_at < datetime.combine(end, time.min, tzinfo=UTC),
            )
        )
        or 0
    )
    aux_rows = db.scalars(
        select(CrewAuxEntry).where(CrewAuxEntry.crew_id == crew_id, CrewAuxEntry.for_date >= start, CrewAuxEntry.for_date < end)
    ).all()
    milestones = db.scalars(
        select(CrewMilestone).where(CrewMilestone.crew_id == crew_id, CrewMilestone.achieved_on >= start, CrewMilestone.achieved_on < end)
    ).all()
    traditions = db.scalars(select(CrewTradition).where(CrewTradition.crew_id == crew_id)).all()
    artists: list[str] = []
    for entry in aux_rows:
        if entry.artist and entry.artist not in artists:
            artists.append(entry.artist)
    return RecapResponse(
        month=start.strftime("%Y-%m"),
        plans=len(plans),
        completed_plans=completed,
        pot_contributions_cents=sum(row.amount_cents for row in pot_rows if row.kind == "contribution"),
        pot_expenses_cents=sum(row.amount_cents for row in pot_rows if row.kind == "expense"),
        reel_items=reel_count,
        aux_songs=len(aux_rows),
        milestones=len(milestones),
        traditions=len(traditions),
        member_count=_count_members(db, crew_id),
        top_artists=artists[:4],
    )
