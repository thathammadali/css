"""add session_resources and session_posts

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-12-25

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "b8c9d0e1f2a3"
down_revision: Union[str, Sequence[str], None] = "a7b8c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "session_resources",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("session_id", sa.Integer(), sa.ForeignKey("sessions.id"), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("url", sa.String(500), nullable=True),
        sa.Column("file_path", sa.String(), nullable=True),
        sa.Column("original_filename", sa.String(), nullable=True),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.CheckConstraint("kind IN ('link', 'file')", name="ck_session_resources_kind"),
        sa.CheckConstraint("char_length(title) >= 3", name="ck_session_resources_title_len"),
    )
    op.create_index("ix_session_resources_id", "session_resources", ["id"])
    op.create_index("ix_session_resources_session_id", "session_resources", ["session_id"])

    op.create_table(
        "session_posts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("session_id", sa.Integer(), sa.ForeignKey("sessions.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("kind IN ('announcement', 'comment')", name="ck_session_posts_kind"),
        sa.CheckConstraint("char_length(body) BETWEEN 1 AND 2000", name="ck_session_posts_body_len"),
    )
    op.create_index("ix_session_posts_id", "session_posts", ["id"])
    op.create_index("ix_session_posts_session_id", "session_posts", ["session_id"])


def downgrade() -> None:
    op.drop_table("session_posts")
    op.drop_table("session_resources")
