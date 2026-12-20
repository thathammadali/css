"""add events.mode (standalone | multi_session)

Existing events become multi_session.

Revision ID: a7b8c9d0e1f2
Revises: f1a2b3c4d5e6
Create Date: 2026-12-20

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "f1a2b3c4d5e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("mode", sa.String(), nullable=False, server_default="multi_session"))
    op.create_check_constraint("ck_events_mode", "events", "mode IN ('standalone', 'multi_session')")


def downgrade() -> None:
    op.drop_constraint("ck_events_mode", "events", type_="check")
    op.drop_column("events", "mode")
