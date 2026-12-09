"""ORM models for MedFind medicine discovery, pharmacies, inventory, and enquiries."""

import uuid
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.types import GeographyPoint


def _utcnow() -> datetime:
    return datetime.now(UTC)


class MedicineCategory(Base):
    """Therapeutic or dosage category for medicines."""

    __tablename__ = "medicine_categories"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    slug: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class Medicine(Base):
    """Catalog medicine entry searchable by brand or generic name (never auto-substituted)."""

    __tablename__ = "medicines"
    __table_args__ = (
        Index("ix_medicines_generic_name", "generic_name"),
        Index("ix_medicines_category_id", "category_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("medicine_categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    brand_name: Mapped[str] = mapped_column(String(200), nullable=False)
    generic_name: Mapped[str] = mapped_column(String(200), nullable=False)
    strength: Mapped[str | None] = mapped_column(String(80), nullable=True)
    dosage_form: Mapped[str | None] = mapped_column(String(80), nullable=True)
    manufacturer: Mapped[str | None] = mapped_column(String(160), nullable=True)
    requires_prescription: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    schedule_class: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    category: Mapped[MedicineCategory | None] = relationship()


class Pharmacy(Base):
    """Directory pharmacy entity (strictly non-login; no pharmacy accounts in v1)."""

    __tablename__ = "pharmacies"
    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('UNVERIFIED', 'VERIFIED')",
            name="valid_pharmacy_verification_status",
        ),
        CheckConstraint(
            "reservation_channel IN ('NONE', 'PHONE_ONLY', 'API', 'EMAIL_VERIFIED')",
            name="valid_pharmacy_reservation_channel",
        ),
        Index("ix_pharmacies_location_gist", "location", postgresql_using="gist"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    location: Mapped[Any] = mapped_column(GeographyPoint, nullable=False)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    hours: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    verification_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="UNVERIFIED"
    )
    reservation_channel: Mapped[str] = mapped_column(
        String(24), nullable=False, default="NONE"
    )
    channel_endpoint: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class Inventory(Base):
    """Pharmacy inventory snapshot with explicit source and confirmation timestamp."""

    __tablename__ = "inventory"
    __table_args__ = (
        UniqueConstraint("pharmacy_id", "medicine_id", name="uq_inventory_pharmacy_medicine"),
        CheckConstraint("quantity >= 0", name="non_negative_inventory_qty"),
        CheckConstraint(
            "source IN ('VERIFIED_IMPORT', 'PLATFORM_UPDATE', 'PARTNER_API')",
            name="valid_inventory_source",
        ),
        Index("ix_inventory_medicine_id", "medicine_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    pharmacy_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pharmacies.id", ondelete="CASCADE"), nullable=False
    )
    medicine_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="VERIFIED_IMPORT")
    last_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    pharmacy: Mapped[Pharmacy] = relationship()
    medicine: Mapped[Medicine] = relationship()


class MedicineBatch(Base):
    """Batch & expiry metadata when provided in verified inventory feeds."""

    __tablename__ = "medicine_batches"
    __table_args__ = (Index("ix_medicine_batches_inventory_id", "inventory_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inventory_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inventory.id", ondelete="CASCADE"), nullable=False
    )
    batch_no: Mapped[str] = mapped_column(String(80), nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class InventoryUpdate(Base):
    """Append-only audit trail for every inventory change/import."""

    __tablename__ = "inventory_updates"
    __table_args__ = (Index("ix_inventory_updates_inventory_id", "inventory_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inventory_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inventory.id", ondelete="CASCADE"), nullable=False
    )
    previous_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    new_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class MedicineEnquiry(Base):
    """Patient enquiry dispatched only to pharmacies with an active channel."""

    __tablename__ = "medicine_enquiries"
    __table_args__ = (
        CheckConstraint(
            "status IN ('SENT', 'ACKNOWLEDGED', 'CONFIRMED_AVAILABLE', 'UNAVAILABLE', 'EXPIRED')",
            name="valid_enquiry_status",
        ),
        Index("ix_medicine_enquiries_patient_id", "patient_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    pharmacy_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pharmacies.id", ondelete="CASCADE"), nullable=False
    )
    medicine_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False
    )
    prescription_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("prescriptions.id", ondelete="SET NULL"), nullable=True
    )
    requested_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="SENT")
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    pharmacy: Mapped[Pharmacy] = relationship()
    medicine: Mapped[Medicine] = relationship()


class Reservation(Base):
    """Reservation exists strictly when an external pharmacy channel confirmed availability."""

    __tablename__ = "reservations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    enquiry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("medicine_enquiries.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    external_reference: Mapped[str] = mapped_column(String(120), nullable=False)
    confirmed_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
