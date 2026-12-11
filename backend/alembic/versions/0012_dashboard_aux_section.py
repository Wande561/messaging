"""Add the Pass the Aux section to existing dashboard preferences.

Revision ID: 0012_dashboard_aux_section
Revises: 0011_crews_and_aux
Create Date: 2026-12-10
"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0012_dashboard_aux_section"
down_revision: Union[str, None] = "0011_crews_and_aux"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    for user_id, sections in bind.execute(
        sa.text("SELECT user_id, sections FROM dashboard_preferences")
    ).fetchall():
        cleaned = list(sections or [])
        if "aux" not in cleaned:
            position = cleaned.index("crews") + 1 if "crews" in cleaned else len(cleaned)
            cleaned.insert(position, "aux")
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
        cleaned = [section for section in (sections or []) if section != "aux"]
        bind.execute(
            sa.text(
                "UPDATE dashboard_preferences SET sections = CAST(:sections AS JSON) "
                "WHERE user_id = :user_id"
            ),
            {"sections": json.dumps(cleaned), "user_id": user_id},
        )
