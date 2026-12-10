"""ORM model for independent doctor clinic chambers."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.types import GeographyPoint


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Chamber(Base):
    """Independent consultation chamber owned by a doctor."""

    __tablename__ = "chambers"
    __table_args__ = (
        CheckConstraint("consultation_fee >= 0", name="non_negative_consultation_fee"),
        CheckConstraint(
            "slot_duration_minutes BETWEEN 5 AND 240",
            name="valid_slot_duration_minutes",
        ),
        Index("ix_chambers_doctor_id", "doctor_id"),
        Index("ix_chambers_location", "location", postgresql_using="gist"),
        Index("ix_chambers_city", "city"),
        Index("ix_chambers_postal_code", "postal_code"),
        Index("ix_chambers_osm_place_id", "osm_place_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    doctor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    address_line1: Mapped[str] = mapped_column(String(240), nullable=False)
    address_line2: Mapped[str | None] = mapped_column(String(240), nullable=True)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    postal_code: Mapped[str] = mapped_column(String(24), nullable=False)
    formatted_address: Mapped[str | None] = mapped_column(String(320), nullable=True)
    locality: Mapped[str | None] = mapped_column(String(120), nullable=True)
    state: Mapped[str | None] = mapped_column(String(100), nullable=True)
    country: Mapped[str | None] = mapped_column(String(100), nullable=True)
    osm_place_id: Mapped[str | None] = mapped_column(String(160), nullable=True)
    latitude_deg: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    longitude_deg: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    location: Mapped[Any] = mapped_column(GeographyPoint(), nullable=False)
    phone: Mapped[str] = mapped_column(String(32), nullable=False)
    consultation_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR")
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="Asia/Kolkata")
    slot_duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=15)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
