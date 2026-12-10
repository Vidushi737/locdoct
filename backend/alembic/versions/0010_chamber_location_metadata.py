"""Add structured open-source location metadata columns to chambers."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_chamber_geo"
down_revision: str | None = "0009_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("chambers", sa.Column("formatted_address", sa.String(length=320), nullable=True))
    op.add_column("chambers", sa.Column("locality", sa.String(length=120), nullable=True))
    op.add_column("chambers", sa.Column("state", sa.String(length=100), nullable=True))
    op.add_column("chambers", sa.Column("country", sa.String(length=100), nullable=True))
    op.add_column("chambers", sa.Column("osm_place_id", sa.String(length=160), nullable=True))
    op.add_column("chambers", sa.Column("latitude_deg", sa.Numeric(precision=9, scale=6), nullable=True))
    op.add_column("chambers", sa.Column("longitude_deg", sa.Numeric(precision=9, scale=6), nullable=True))
    op.create_index("ix_chambers_city", "chambers", ["city"])
    op.create_index("ix_chambers_postal_code", "chambers", ["postal_code"])
    op.create_index("ix_chambers_osm_place_id", "chambers", ["osm_place_id"])


def downgrade() -> None:
    op.drop_index("ix_chambers_osm_place_id", table_name="chambers")
    op.drop_index("ix_chambers_postal_code", table_name="chambers")
    op.drop_index("ix_chambers_city", table_name="chambers")
    op.drop_column("chambers", "longitude_deg")
    op.drop_column("chambers", "latitude_deg")
    op.drop_column("chambers", "osm_place_id")
    op.drop_column("chambers", "country")
    op.drop_column("chambers", "state")
    op.drop_column("chambers", "locality")
    op.drop_column("chambers", "formatted_address")

