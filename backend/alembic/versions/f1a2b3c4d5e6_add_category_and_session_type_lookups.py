"""add event_categories and session_types lookups, hosting society backfill

Creates the two lookup tables (names unique case-insensitively), adds
events.category_id and sessions.session_type_id, seeds the lookups, links
existing events to categories, and backfills empty events.organizer.

FOLLOW-UP BEFORE HANDOVER: events.category (the string column) is kept as a
mirror of the category name so this migration is reversible. category_id is
the source of truth. Drop events.category in a later migration once nothing
reads it.

The downgrade does not restore organizer values that were NULL or empty
before the backfill.

Revision ID: f1a2b3c4d5e6
Revises: e6f7a8b9cbdc
Create Date: 2026-12-20

"""
import re
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, Sequence[str], None] = "e6f7a8b9cbdc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SESSION_TYPES = ["Workshop", "Seminar", "Webinar"]
CATEGORIES = ["Robotics & Hardware", "Design & Media", "Cloud & DevOps", "Cybersecurity", "General"]
DEFAULT_ORGANIZER = "Computer Science Society"


def _lookup_table(name: str) -> None:
    op.create_table(
        name,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index(f"ix_{name}_id", name, ["id"])
    op.create_index(f"uq_{name}_name_lower", name, [sa.text("lower(name)")], unique=True)


def upgrade() -> None:
    _lookup_table("event_categories")
    _lookup_table("session_types")
    op.add_column("events", sa.Column("category_id", sa.Integer(), sa.ForeignKey("event_categories.id"), nullable=True))
    op.add_column("sessions", sa.Column("session_type_id", sa.Integer(), sa.ForeignKey("session_types.id"), nullable=True))

    bind = op.get_bind()

    # Session types.
    for name in SESSION_TYPES:
        bind.execute(sa.text("INSERT INTO session_types (name, is_default) VALUES (:n, true)"), {"n": name})

    # Categories already used by events: collapse case/whitespace variants, keep first-seen casing.
    canonical: dict[str, str] = {}  # lower-case key -> canonical name
    event_key: dict[int, str | None] = {}
    for event_id, raw in bind.execute(sa.text("SELECT id, category FROM events ORDER BY id")).all():
        name = re.sub(r"\s+", " ", raw or "").strip()[:50].strip()
        if len(name) < 2:
            event_key[event_id] = None  # empty (or one character): left without a category
            continue
        key = name.lower()
        canonical.setdefault(key, name)
        event_key[event_id] = key
    for name in canonical.values():
        bind.execute(sa.text("INSERT INTO event_categories (name, is_default) VALUES (:n, false)"), {"n": name})

    # Seed defaults; a name that already exists is only marked as a default.
    for name in CATEGORIES:
        if name.lower() in canonical:
            bind.execute(sa.text("UPDATE event_categories SET is_default = true WHERE lower(name) = :k"), {"k": name.lower()})
        else:
            bind.execute(sa.text("INSERT INTO event_categories (name, is_default) VALUES (:n, true)"), {"n": name})

    # Link events and make events.category the canonical name (NULL when empty).
    ids = {k: i for i, k in bind.execute(sa.text("SELECT id, lower(name) FROM event_categories")).all()}
    for event_id, key in event_key.items():
        if key is None:
            bind.execute(sa.text("UPDATE events SET category_id = NULL, category = NULL WHERE id = :e"), {"e": event_id})
        else:
            bind.execute(
                sa.text("UPDATE events SET category_id = :c, category = :n WHERE id = :e"),
                {"c": ids[key], "n": canonical[key], "e": event_id},
            )

    # Hosting society default.
    bind.execute(
        sa.text("UPDATE events SET organizer = :o WHERE organizer IS NULL OR btrim(organizer) = ''"),
        {"o": DEFAULT_ORGANIZER},
    )


def downgrade() -> None:
    op.drop_column("sessions", "session_type_id")
    op.drop_column("events", "category_id")
    op.drop_table("session_types")
    op.drop_table("event_categories")
