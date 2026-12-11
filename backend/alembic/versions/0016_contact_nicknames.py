"""Add private per-user contact nicknames.

Revision ID: 0016_contact_nicknames
Revises: 0015_status_audience
"""
from alembic import op
import sqlalchemy as sa


revision = "0016_contact_nicknames"
down_revision = "0015_status_audience"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "contact_nicknames",
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("contact_id", sa.Uuid(), nullable=False),
        sa.Column("nickname", sa.String(length=80), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["contact_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("owner_id", "contact_id"),
        sa.CheckConstraint("owner_id <> contact_id", name="ck_contact_nicknames_not_self"),
    )
    op.create_index("ix_contact_nicknames_contact_id", "contact_nicknames", ["contact_id"])


def downgrade():
    op.drop_index("ix_contact_nicknames_contact_id", table_name="contact_nicknames")
    op.drop_table("contact_nicknames")
