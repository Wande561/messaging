"""Add attachments, reactions, replies, message actions, group roles, and push.

Revision ID: 0009_communications
Revises: 0008_presence_privacy
Create Date: 2026-11-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0009_communications"
down_revision: Union[str, None] = "0008_presence_privacy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("messages", sa.Column("reply_to_id", sa.Uuid(), nullable=True))
    op.add_column("messages", sa.Column("forwarded_from_message_id", sa.Uuid(), nullable=True))
    op.add_column("messages", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(
        "fk_messages_reply_to", "messages", "messages", ["reply_to_id"], ["id"], ondelete="SET NULL"
    )
    op.create_foreign_key(
        "fk_messages_forwarded_from",
        "messages",
        "messages",
        ["forwarded_from_message_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "conversation_participants",
        sa.Column("role", sa.String(length=16), server_default="member", nullable=False),
    )
    op.add_column(
        "conversation_participants",
        sa.Column("is_muted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column("conversation_participants", sa.Column("archived_at", sa.DateTime(timezone=True)))
    op.add_column("conversation_participants", sa.Column("pinned_at", sa.DateTime(timezone=True)))
    op.add_column("conversation_participants", sa.Column("cleared_at", sa.DateTime(timezone=True)))

    op.execute(
        """
        WITH ranked AS (
            SELECT p.conversation_id, p.user_id,
                   row_number() OVER (PARTITION BY p.conversation_id ORDER BY p.joined_at, p.user_id) AS rank
            FROM conversation_participants p
            JOIN conversations c ON c.id = p.conversation_id
            WHERE c.kind = 'group'
        )
        UPDATE conversation_participants p
        SET role = 'admin'
        FROM ranked r
        WHERE p.conversation_id = r.conversation_id
          AND p.user_id = r.user_id
          AND r.rank = 1
        """
    )

    op.create_table(
        "attachments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.Uuid(), nullable=True),
        sa.Column("uploader_id", sa.Uuid(), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=True),
        sa.Column("content_type", sa.String(length=128), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploader_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_attachments_message_id", "attachments", ["message_id"])
    op.create_index("ix_attachments_uploader_id", "attachments", ["uploader_id"])

    op.create_table(
        "message_reactions",
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("emoji", sa.String(length=8), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("message_id", "user_id", "emoji"),
    )
    op.create_index("ix_message_reactions_message_id", "message_reactions", ["message_id"])

    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.String(length=255), nullable=False),
        sa.Column("auth", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("endpoint", name="uq_push_subscriptions_endpoint"),
    )
    op.create_index("ix_push_subscriptions_user_id", "push_subscriptions", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_push_subscriptions_user_id", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
    op.drop_index("ix_message_reactions_message_id", table_name="message_reactions")
    op.drop_table("message_reactions")
    op.drop_index("ix_attachments_uploader_id", table_name="attachments")
    op.drop_index("ix_attachments_message_id", table_name="attachments")
    op.drop_table("attachments")
    op.drop_column("conversation_participants", "cleared_at")
    op.drop_column("conversation_participants", "pinned_at")
    op.drop_column("conversation_participants", "archived_at")
    op.drop_column("conversation_participants", "is_muted")
    op.drop_column("conversation_participants", "role")
    op.drop_constraint("fk_messages_forwarded_from", "messages", type_="foreignkey")
    op.drop_constraint("fk_messages_reply_to", "messages", type_="foreignkey")
    op.drop_column("messages", "deleted_at")
    op.drop_column("messages", "forwarded_from_message_id")
    op.drop_column("messages", "reply_to_id")
