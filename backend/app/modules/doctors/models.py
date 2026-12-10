"""ORM models for doctors, qualifications, and verification documents."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Doctor(Base):
    """Doctor profile 1:1 with users."""

    __tablename__ = "doctors"
    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('UNSUBMITTED', 'PENDING', 'VERIFIED', 'REJECTED')",
            name="valid_verification_status",
        ),
        CheckConstraint("experience_years >= 0", name="non_negative_experience_years"),
        Index("ix_doctors_verification_status", "verification_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    specialization: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    registration_number: Mapped[str | None] = mapped_column(String(80), nullable=True)
    registration_council: Mapped[str | None] = mapped_column(String(120), nullable=True)
    experience_years: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    photo_file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("stored_files.id", ondelete="SET NULL"), nullable=True
    )
    verification_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="PENDING"
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verification_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    auto_confirm_appointments: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    pending_expiry_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=30
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    qualifications: Mapped[list["DoctorQualification"]] = relationship(back_populates="doctor")
    verification_documents: Mapped[list["DoctorVerificationDocument"]] = relationship(
        back_populates="doctor"
    )


class DoctorQualification(Base):
    """Academic degrees and credentials held by a doctor."""

    __tablename__ = "doctor_qualifications"
    __table_args__ = (Index("ix_doctor_qualifications_doctor_id", "doctor_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    doctor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False
    )
    degree: Mapped[str] = mapped_column(String(120), nullable=False)
    institution: Mapped[str] = mapped_column(String(200), nullable=False)
    completion_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    doctor: Mapped[Doctor] = relationship(back_populates="qualifications")


class DoctorVerificationDocument(Base):
    """Private verification documents submitted by a doctor."""

    __tablename__ = "doctor_verification_documents"
    __table_args__ = (Index("ix_doctor_verification_documents_doctor_id", "doctor_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    doctor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False
    )
    file_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("stored_files.id", ondelete="RESTRICT"), nullable=False
    )
    document_type: Mapped[str] = mapped_column(String(64), nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    doctor: Mapped[Doctor] = relationship(back_populates="verification_documents")
