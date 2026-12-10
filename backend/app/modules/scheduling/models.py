"""ORM models for chamber schedules, breaks, doctor leaves, and materialized slots."""

import uuid
from datetime import UTC, date, datetime, time
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    Time,
)
from sqlalchemy.dialects.postgresql import JSONB, TSTZRANGE, UUID, ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ChamberSchedule(Base):
    """Weekly recurring opening hours for a single chamber."""

    __tablename__ = "chamber_schedules"
    __table_args__ = (
        CheckConstraint("weekday BETWEEN 0 AND 6", name="valid_weekday"),
        CheckConstraint("close_time > open_time", name="close_after_open"),
        CheckConstraint(
            "slot_duration_override_minutes IS NULL "
            "OR slot_duration_override_minutes BETWEEN 5 AND 240",
            name="valid_slot_duration_override",
        ),
        Index("ix_chamber_schedules_chamber_id", "chamber_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    chamber_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chambers.id", ondelete="CASCADE"), nullable=False
    )
    weekday: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    open_time: Mapped[time] = mapped_column(Time, nullable=False)
    close_time: Mapped[time] = mapped_column(Time, nullable=False)
    slot_duration_override_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    breaks: Mapped[list["ChamberBreak"]] = relationship(
        back_populates="schedule", cascade="all, delete-orphan"
    )


class ChamberBreak(Base):
    """Intra-day break window inside a ChamberSchedule."""

    __tablename__ = "chamber_breaks"
    __table_args__ = (
        CheckConstraint("end_time > start_time", name="end_after_start"),
        Index("ix_chamber_breaks_schedule_id", "schedule_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    schedule_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chamber_schedules.id", ondelete="CASCADE"), nullable=False
    )
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    label: Mapped[str | None] = mapped_column(String(80), nullable=True)

    schedule: Mapped["ChamberSchedule"] = relationship(back_populates="breaks")


class DoctorLeave(Base):
    """Date-range unavailability for a doctor across all or one chamber."""

    __tablename__ = "doctor_leaves"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="end_date_after_start_date"),
        Index("ix_doctor_leaves_doctor_id", "doctor_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    doctor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False
    )
    chamber_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chambers.id", ondelete="CASCADE"), nullable=True
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AppointmentSlot(Base):
    """Materialized concrete slot when manually closed/opened or booked."""

    __tablename__ = "appointment_slots"
    __table_args__ = (
        CheckConstraint("status IN ('OPEN', 'CLOSED', 'BOOKED')", name="valid_slot_status"),
        ExcludeConstraint(
            ("chamber_id", "="),
            ("slot_range", "&&"),
            name="ex_appointment_slots_no_overlap",
            using="gist",
        ),
        Index("ix_appointment_slots_chamber_id", "chamber_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    chamber_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chambers.id", ondelete="CASCADE"), nullable=False
    )
    slot_range: Mapped[Any] = mapped_column(TSTZRANGE(), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="OPEN")
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class DateAvailabilityOverride(Base):
    """Date-specific special hours or closure overriding weekly chamber schedules."""

    __tablename__ = "date_availability_overrides"
    __table_args__ = (
        Index("ix_date_overrides_chamber_date", "chamber_id", "override_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    chamber_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chambers.id", ondelete="CASCADE"), nullable=False
    )
    override_date: Mapped[date] = mapped_column(Date, nullable=False)
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    open_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    close_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    slot_duration_override_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    breaks_json: Mapped[list[dict[str, str]] | None] = mapped_column(JSONB, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
