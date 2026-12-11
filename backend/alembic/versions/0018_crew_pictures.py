"""Add uploaded crew pictures.

Revision ID: 0018_crew_pictures
Revises: 0017_status_audience_contacts
"""
from alembic import op
import sqlalchemy as sa


revision = "0018_crew_pictures"
down_revision = "0017_status_audience_contacts"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("crews", sa.Column("avatar_attachment_id", sa.Uuid(), nullable=True))
    op.create_unique_constraint("uq_crews_avatar_attachment_id", "crews", ["avatar_attachment_id"])
    op.create_foreign_key(
        "fk_crews_avatar_attachment_id_attachments",
        "crews",
        "attachments",
        ["avatar_attachment_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade():
    op.drop_constraint("fk_crews_avatar_attachment_id_attachments", "crews", type_="foreignkey")
    op.drop_constraint("uq_crews_avatar_attachment_id", "crews", type_="unique")
    op.drop_column("crews", "avatar_attachment_id")
