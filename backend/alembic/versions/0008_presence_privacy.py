"""Add presence and last-seen privacy controls.

Revision ID: 0008_presence_privacy
Revises: 0007_account_privacy
Create Date: 2026-11-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0008_presence_privacy"
down_revision: Union[str, None] = "0007_account_privacy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("show_online_status", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.add_column(
        "users",
        sa.Column("show_last_seen", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("users", "show_last_seen")
    op.drop_column("users", "show_online_status")
