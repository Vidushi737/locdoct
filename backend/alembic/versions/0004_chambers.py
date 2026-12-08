"""Create chambers table with PostGIS GEOGRAPHY(Point, 4326) column and GiST index.

Revision ID: 0004_chambers
Revises: 0003_patient_and_doctor_profiles
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.types import GeographyPoint

revision: str = "0004_chambers"
down_revision: str | Sequence[str] | None = "0003_patient_and_doctor_profiles"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "chambers",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("address_line1", sa.String(length=240), nullable=False),
        sa.Column("address_line2", sa.String(length=240), nullable=True),
        sa.Column("city", sa.String(length=100), nullable=False),
        sa.Column("postal_code", sa.String(length=24), nullable=False),
        sa.Column("location", GeographyPoint(), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("consultation_fee", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="INR"),
        sa.Column(
            "timezone", sa.String(length=64), nullable=False, server_default="Asia/Kolkata"
        ),
        sa.Column("slot_duration_minutes", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "consultation_fee >= 0", name="ck_chambers_non_negative_consultation_fee"
        ),
        sa.CheckConstraint(
            "slot_duration_minutes BETWEEN 5 AND 240",
            name="ck_chambers_valid_slot_duration_minutes",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_id"],
            ["doctors.id"],
            name="fk_chambers_doctor_id_doctors",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_chambers"),
    )
    op.create_index("ix_chambers_doctor_id", "chambers", ["doctor_id"], unique=False)
    op.create_index(
        "ix_chambers_location",
        "chambers",
        ["location"],
        unique=False,
        postgresql_using="gist",
    )


def downgrade() -> None:
    op.drop_index("ix_chambers_location", table_name="chambers", postgresql_using="gist")
    op.drop_index("ix_chambers_doctor_id", table_name="chambers")
    op.drop_table("chambers")
