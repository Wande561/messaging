"""Add status audience setting.

Revision ID: 0015_status_audience
Revises: 0014_statuses
"""
from alembic import op
import sqlalchemy as sa

revision = "0015_status_audience"
down_revision = "0014_statuses"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("status_audience", sa.String(20), nullable=False, server_default="conversations"))


def downgrade():
    op.drop_column("users", "status_audience")
