"""Add direct conversation identity and per-participant read watermarks.

Revision ID: 0004_messaging
Revises: 0003_profiles
Create Date: 2026-11-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004_messaging"
down_revision: Union[str, None] = "0003_profiles"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("conversations", sa.Column("direct_key", sa.String(length=73), nullable=True))
    op.create_index("ix_conversations_direct_key", "conversations", ["direct_key"], unique=True)

    op.add_column(
        "conversation_participants",
        sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=True),
    )

    # Backfill existing two-person direct conversations. Where duplicates already
    # exist, only the oldest conversation receives the canonical key; the rest
    # stay readable and are left untouched rather than deleted.
    op.execute(
        """
        WITH pairs AS (
            SELECT c.id,
                   string_agg(p.user_id::text, ':' ORDER BY p.user_id::text) AS pair_key
            FROM conversations c
            JOIN conversation_participants p ON p.conversation_id = c.id
            WHERE c.kind = 'direct'
            GROUP BY c.id
            HAVING count(*) = 2
        ), ranked AS (
            SELECT id, pair_key,
                   row_number() OVER (PARTITION BY pair_key ORDER BY id) AS rank
            FROM pairs
        )
        UPDATE conversations c
        SET direct_key = ranked.pair_key
        FROM ranked
        WHERE c.id = ranked.id AND ranked.rank = 1
        """
    )


def downgrade() -> None:
    op.drop_column("conversation_participants", "last_read_at")
    op.drop_index("ix_conversations_direct_key", table_name="conversations")
    op.drop_column("conversations", "direct_key")
