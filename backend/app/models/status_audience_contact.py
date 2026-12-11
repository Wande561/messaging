import uuid

from sqlalchemy import CheckConstraint, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class StatusAudienceContact(Base):
    __tablename__ = "status_audience_contacts"
    __table_args__ = (
        CheckConstraint(
            "audience IN ('exclude', 'only_share_with')",
            name="ck_status_audience_contacts_audience",
        ),
        CheckConstraint("owner_id <> contact_id", name="ck_status_audience_contacts_not_self"),
    )

    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    contact_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    audience: Mapped[str] = mapped_column(String(20), primary_key=True)
