"""Create MedFind medicine catalog, pharmacies, inventory, enquiries, and reservations tables.

Revision ID: 0008_medfind
Revises: 0007_medical_records
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.types import GeographyPoint

revision: str = "0008_medfind"
down_revision: str | Sequence[str] | None = "0007_medical_records"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO system_settings (key, value, description)
        VALUES
          ('inventory_fresh_window_hours', '24'::jsonb, 'Hours within which inventory is RECENTLY_CONFIRMED'),
          ('inventory_stale_window_days', '7'::jsonb, 'Days threshold for stale pharmacy stock warning')
        ON CONFLICT (key) DO NOTHING;
        """
    )

    op.create_table(
        "medicine_categories",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("id", name="pk_medicine_categories"),
        sa.UniqueConstraint("name", name="uq_medicine_categories_name"),
        sa.UniqueConstraint("slug", name="uq_medicine_categories_slug"),
    )

    op.create_table(
        "medicines",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("category_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("brand_name", sa.String(length=200), nullable=False),
        sa.Column("generic_name", sa.String(length=200), nullable=False),
        sa.Column("strength", sa.String(length=80), nullable=True),
        sa.Column("dosage_form", sa.String(length=80), nullable=True),
        sa.Column("manufacturer", sa.String(length=160), nullable=True),
        sa.Column("requires_prescription", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("schedule_class", sa.String(length=32), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["category_id"], ["medicine_categories.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_medicines"),
    )
    op.create_index("ix_medicines_generic_name", "medicines", ["generic_name"])
    op.create_index("ix_medicines_category_id", "medicines", ["category_id"])
    op.execute(
        "CREATE INDEX ix_medicines_brand_trgm ON medicines USING gin (brand_name gin_trgm_ops);"
    )
    op.execute(
        "CREATE INDEX ix_medicines_generic_trgm ON medicines USING gin (generic_name gin_trgm_ops);"
    )

    op.create_table(
        "pharmacies",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("address", sa.Text(), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=True),
        sa.Column("location", GeographyPoint(), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=True),
        sa.Column(
            "hours",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "verification_status",
            sa.String(length=24),
            nullable=False,
            server_default="UNVERIFIED",
        ),
        sa.Column(
            "reservation_channel",
            sa.String(length=24),
            nullable=False,
            server_default="NONE",
        ),
        sa.Column("channel_endpoint", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "verification_status IN ('UNVERIFIED', 'VERIFIED')",
            name="ck_pharmacies_valid_pharmacy_verification_status",
        ),
        sa.CheckConstraint(
            "reservation_channel IN ('NONE', 'PHONE_ONLY', 'API', 'EMAIL_VERIFIED')",
            name="ck_pharmacies_valid_pharmacy_reservation_channel",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_pharmacies"),
    )
    op.create_index(
        "ix_pharmacies_location_gist",
        "pharmacies",
        ["location"],
        postgresql_using="gist",
    )

    op.create_table(
        "inventory",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("pharmacy_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("medicine_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("price", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("source", sa.String(length=32), nullable=False, server_default="VERIFIED_IMPORT"),
        sa.Column("last_confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("quantity >= 0", name="ck_inventory_non_negative_inventory_qty"),
        sa.CheckConstraint(
            "source IN ('VERIFIED_IMPORT', 'PLATFORM_UPDATE', 'PARTNER_API')",
            name="ck_inventory_valid_inventory_source",
        ),
        sa.ForeignKeyConstraint(["medicine_id"], ["medicines.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["pharmacy_id"], ["pharmacies.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_inventory"),
        sa.UniqueConstraint("pharmacy_id", "medicine_id", name="uq_inventory_pharmacy_medicine"),
    )
    op.create_index("ix_inventory_medicine_id", "inventory", ["medicine_id"])

    op.create_table(
        "medicine_batches",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("batch_no", sa.String(length=80), nullable=False),
        sa.Column("expiry_date", sa.Date(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["inventory_id"], ["inventory.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_medicine_batches"),
    )
    op.create_index("ix_medicine_batches_inventory_id", "medicine_batches", ["inventory_id"])

    op.create_table(
        "inventory_updates",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("previous_quantity", sa.Integer(), nullable=True),
        sa.Column("new_quantity", sa.Integer(), nullable=False),
        sa.Column("source", sa.String(length=32), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["inventory_id"], ["inventory.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_inventory_updates"),
    )
    op.create_index("ix_inventory_updates_inventory_id", "inventory_updates", ["inventory_id"])

    op.create_table(
        "medicine_enquiries",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("patient_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("pharmacy_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("medicine_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("prescription_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("requested_quantity", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="SENT"),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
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
        sa.CheckConstraint(
            "status IN ('SENT', 'ACKNOWLEDGED', 'CONFIRMED_AVAILABLE', 'UNAVAILABLE', 'EXPIRED')",
            name="ck_medicine_enquiries_valid_enquiry_status",
        ),
        sa.ForeignKeyConstraint(["medicine_id"], ["medicines.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["patient_id"], ["patients.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["pharmacy_id"], ["pharmacies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["prescription_id"], ["prescriptions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_medicine_enquiries"),
    )
    op.create_index("ix_medicine_enquiries_patient_id", "medicine_enquiries", ["patient_id"])

    op.create_table(
        "reservations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("enquiry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("external_reference", sa.String(length=120), nullable=False),
        sa.Column("confirmed_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["enquiry_id"], ["medicine_enquiries.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_reservations"),
        sa.UniqueConstraint("enquiry_id", name="uq_reservations_enquiry_id"),
    )


def downgrade() -> None:
    op.drop_table("reservations")
    op.drop_index("ix_medicine_enquiries_patient_id", table_name="medicine_enquiries")
    op.drop_table("medicine_enquiries")
    op.drop_index("ix_inventory_updates_inventory_id", table_name="inventory_updates")
    op.drop_table("inventory_updates")
    op.drop_index("ix_medicine_batches_inventory_id", table_name="medicine_batches")
    op.drop_table("medicine_batches")
    op.drop_index("ix_inventory_medicine_id", table_name="inventory")
    op.drop_table("inventory")
    op.drop_index("ix_pharmacies_location_gist", table_name="pharmacies")
    op.drop_table("pharmacies")
    op.execute("DROP INDEX IF EXISTS ix_medicines_generic_trgm;")
    op.execute("DROP INDEX IF EXISTS ix_medicines_brand_trgm;")
    op.drop_index("ix_medicines_category_id", table_name="medicines")
    op.drop_index("ix_medicines_generic_name", table_name="medicines")
    op.drop_table("medicines")
    op.drop_table("medicine_categories")
