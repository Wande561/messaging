"""Add group titles, delivery watermarks, and merge legacy duplicate directs.

Revision ID: 0005_realtime_groups
Revises: 0004_messaging
Create Date: 2026-11-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0005_realtime_groups"
down_revision: Union[str, None] = "0004_messaging"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("conversations", sa.Column("title", sa.String(length=120), nullable=True))
    op.add_column(
        "conversation_participants",
        sa.Column("last_delivered_at", sa.DateTime(timezone=True), nullable=True),
    )

    # Read implies delivered for existing data.
    op.execute(
        """
        UPDATE conversation_participants
        SET last_delivered_at = last_read_at
        WHERE last_read_at IS NOT NULL AND last_delivered_at IS NULL
        """
    )

    # Merge legacy duplicate direct conversations into the canonical row while
    # preserving every message and the strongest read/delivery watermark.
    op.execute(
        """
        CREATE TEMP TABLE _conversation_merge ON COMMIT DROP AS
        WITH pairs AS (
            SELECT c.id,
                   c.direct_key,
                   string_agg(p.user_id::text, ':' ORDER BY p.user_id::text) AS pair_key,
                   min(c.created_at) AS created_at
            FROM conversations c
            JOIN conversation_participants p ON p.conversation_id = c.id
            WHERE c.kind = 'direct'
            GROUP BY c.id
            HAVING count(*) = 2
        ), ranked AS (
            SELECT id, direct_key, pair_key,
                   row_number() OVER (
                       PARTITION BY pair_key
                       ORDER BY (direct_key IS NOT NULL) DESC, created_at, id
                   ) AS rank
            FROM pairs
        )
        SELECT duplicate.id AS duplicate_id,
               canonical.id AS canonical_id,
               canonical.pair_key AS pair_key
        FROM ranked duplicate
        JOIN ranked canonical
          ON canonical.pair_key = duplicate.pair_key AND canonical.rank = 1
        WHERE duplicate.rank > 1
        """
    )
    op.execute(
        """
        UPDATE messages
        SET conversation_id = merge.canonical_id
        FROM _conversation_merge merge
        WHERE messages.conversation_id = merge.duplicate_id
        """
    )
    op.execute(
        """
        UPDATE conversation_participants target
        SET last_read_at = GREATEST(target.last_read_at, source.last_read_at),
            last_delivered_at = GREATEST(target.last_delivered_at, source.last_delivered_at)
        FROM _conversation_merge merge
        JOIN conversation_participants source
          ON source.conversation_id = merge.duplicate_id
        WHERE target.conversation_id = merge.canonical_id
          AND target.user_id = source.user_id
        """
    )
    op.execute(
        """
        DELETE FROM conversations
        USING _conversation_merge merge
        WHERE conversations.id = merge.duplicate_id
        """
    )
    op.execute(
        """
        UPDATE conversations
        SET direct_key = merge.pair_key
        FROM _conversation_merge merge
        WHERE conversations.id = merge.canonical_id
          AND conversations.direct_key IS NULL
        """
    )


def downgrade() -> None:
    # The duplicate-conversation merge is a one-way data repair; schema changes
    # can be rolled back, but merged history cannot be split back into rows.
    op.drop_column("conversation_participants", "last_delivered_at")
    op.drop_column("conversations", "title")
