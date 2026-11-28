"""Add user profiles, discovery fields, and profile image metadata.

Revision ID: 0003_profiles
Revises: 0002_authentication
Create Date: 2026-11-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_profiles"
down_revision: Union[str, None] = "0002_authentication"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("display_name", sa.String(length=80), nullable=True))
    op.add_column("users", sa.Column("bio", sa.Text(), nullable=True))
    op.add_column(
        "users",
        sa.Column("is_suspended", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.execute("UPDATE users SET display_name = username WHERE display_name IS NULL")
    op.alter_column("users", "display_name", existing_type=sa.String(length=80), nullable=False)

    op.create_index("uq_users_username_lower", "users", [sa.text("lower(username)")], unique=True)
    op.create_index("ix_users_display_name_lower", "users", [sa.text("lower(display_name)")], unique=False)
    op.create_index("ix_users_is_suspended", "users", ["is_suspended"], unique=False)

    op.create_table(
        "profile_images",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=64), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("checksum", sa.String(length=64), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_profile_images_user_id", "profile_images", ["user_id"], unique=True)
    op.create_index("ix_profile_images_storage_key", "profile_images", ["storage_key"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_profile_images_storage_key", table_name="profile_images")
    op.drop_index("ix_profile_images_user_id", table_name="profile_images")
    op.drop_table("profile_images")
    op.drop_index("ix_users_is_suspended", table_name="users")
    op.drop_index("ix_users_display_name_lower", table_name="users")
    op.drop_index("uq_users_username_lower", table_name="users")
    op.drop_column("users", "is_suspended")
    op.drop_column("users", "bio")
    op.drop_column("users", "display_name")
