"""Add daily scheduling overrides, doctor approval settings, expiry, and private notes."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0011_sched_ovr"
down_revision: str | None = "0010_chamber_geo"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "doctors",
        sa.Column(
            "auto_confirm_appointments",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "doctors",
        sa.Column(
            "pending_expiry_minutes",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("30"),
        ),
    )
    op.add_column(
        "appointments",
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "appointments",
        sa.Column("doctor_notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_appointments_status_expires", "appointments", ["status", "expires_at"])

    op.create_table(
        "date_availability_overrides",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "chamber_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("chambers.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("override_date", sa.Date(), nullable=False),
        sa.Column("is_available", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("open_time", sa.Time(), nullable=True),
        sa.Column("close_time", sa.Time(), nullable=True),
        sa.Column("slot_duration_override_minutes", sa.Integer(), nullable=True),
        sa.Column("breaks_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_date_overrides_chamber_date",
        "date_availability_overrides",
        ["chamber_id", "override_date"],
    )


def downgrade() -> None:
    op.drop_index("ix_date_overrides_chamber_date", table_name="date_availability_overrides")
    op.drop_table("date_availability_overrides")
    op.drop_index("ix_appointments_status_expires", table_name="appointments")
    op.drop_column("appointments", "doctor_notes")
    op.drop_column("appointments", "expires_at")
    op.drop_column("doctors", "pending_expiry_minutes")
    op.drop_column("doctors", "auto_confirm_appointments")
