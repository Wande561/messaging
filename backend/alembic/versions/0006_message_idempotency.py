"""Add idempotency keys for message sends.

Revision ID: 0006_message_idempotency
Revises: 0005_realtime_groups
Create Date: 2026-11-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0006_message_idempotency"
down_revision: Union[str, None] = "0005_realtime_groups"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("messages", sa.Column("client_message_id", sa.String(length=64), nullable=True))
    op.create_unique_constraint(
        "uq_messages_sender_client_id",
        "messages",
        ["sender_id", "client_message_id"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_messages_sender_client_id", "messages", type_="unique")
    op.drop_column("messages", "client_message_id")
