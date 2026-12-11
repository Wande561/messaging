"""Remove the day section from dashboard preferences.

Revision ID: 0013_remove_day_section
Revises: 0012_dashboard_aux_section
Create Date: 2026-12-10
"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0013_remove_day_section"
down_revision: Union[str, None] = "0012_dashboard_aux_section"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    for user_id, sections in bind.execute(
        sa.text("SELECT user_id, sections FROM dashboard_preferences")
    ).fetchall():
        cleaned = [section for section in (sections or []) if section != "day"]
        bind.execute(
            sa.text(
                "UPDATE dashboard_preferences SET sections = CAST(:sections AS JSON) "
                "WHERE user_id = :user_id"
            ),
            {"sections": json.dumps(cleaned), "user_id": user_id},
        )


def downgrade() -> None:
    bind = op.get_bind()
    for user_id, sections in bind.execute(
        sa.text("SELECT user_id, sections FROM dashboard_preferences")
    ).fetchall():
        cleaned = list(sections or [])
        if "day" not in cleaned:
            cleaned.insert(0, "day")
        bind.execute(
            sa.text(
                "UPDATE dashboard_preferences SET sections = CAST(:sections AS JSON) "
                "WHERE user_id = :user_id"
            ),
            {"sections": json.dumps(cleaned), "user_id": user_id},
        )
