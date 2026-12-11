"""Add status audience contact lists.

Revision ID: 0017_status_audience_contacts
Revises: 0016_contact_nicknames
"""
from alembic import op
import sqlalchemy as sa


revision = "0017_status_audience_contacts"
down_revision = "0016_contact_nicknames"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("UPDATE users SET status_audience = 'conversations' WHERE status_audience = 'only_me'")
    op.create_table(
        "status_audience_contacts",
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("contact_id", sa.Uuid(), nullable=False),
        sa.Column("audience", sa.String(length=20), nullable=False),
        sa.CheckConstraint(
            "audience IN ('exclude', 'only_share_with')",
            name="ck_status_audience_contacts_audience",
        ),
        sa.CheckConstraint("owner_id <> contact_id", name="ck_status_audience_contacts_not_self"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["contact_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("owner_id", "contact_id", "audience"),
    )


def downgrade():
    op.execute(
        "UPDATE users SET status_audience = 'conversations' "
        "WHERE status_audience IN ('exclude', 'only_share_with')"
    )
    op.drop_table("status_audience_contacts")
