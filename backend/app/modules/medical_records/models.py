"""ORM models for medical records, private attachments, and access audit logs."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import INET, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.files import StoredFile


def _utcnow() -> datetime:
    return datetime.now(UTC)


class MedicalRecord(Base):
    """Patient medical record with privacy flag and relationship-based doctor access."""

    __tablename__ = "medical_records"
    __table_args__ = (
        CheckConstraint(
            "record_type IN ('LAB_REPORT', 'PRESCRIPTION', 'IMAGING', "
            "'DISCHARGE_SUMMARY', 'CLINICAL_NOTE', 'OTHER')",
            name="valid_medical_record_type",
        ),
        CheckConstraint(
            "source IN ('PATIENT_UPLOAD', 'CONSULTATION')",
            name="valid_medical_record_source",
        ),
        Index("ix_medical_records_patient_id", "patient_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("patients.id", ondelete="CASCADE"), nullable=False
    )
    record_type: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    recorded_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="PATIENT_UPLOAD")
    is_private: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    shared_with_doctor_ids: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    files: Mapped[list["MedicalFile"]] = relationship(
        back_populates="record",
        cascade="all, delete-orphan",
        order_by="MedicalFile.created_at.desc()",
    )

    def to_summary_dict(self) -> dict[str, Any]:
        return {
            "id": str(self.id),
            "title": self.title,
            "record_type": self.record_type,
        }


class MedicalFile(Base):
    """Join table linking a medical record to an encrypted/private StoredFile object."""

    __tablename__ = "medical_files"
    __table_args__ = (Index("ix_medical_files_record_id", "record_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    record_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("medical_records.id", ondelete="CASCADE"), nullable=False
    )
    stored_file_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("stored_files.id", ondelete="RESTRICT"), nullable=False
    )
    uploaded_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    record: Mapped[MedicalRecord] = relationship(back_populates="files")
    stored_file: Mapped[StoredFile] = relationship()


class MedicalRecordAccessLog(Base):
    """Fail-closed audit log recording every view, download, upload, or delete."""

    __tablename__ = "medical_record_access_logs"
    __table_args__ = (
        CheckConstraint(
            "action IN ('VIEW', 'DOWNLOAD', 'UPLOAD', 'DELETE')",
            name="valid_record_access_action",
        ),
        Index("ix_medical_record_access_logs_record_id", "record_id"),
        Index("ix_medical_record_access_logs_accessor", "accessor_user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    record_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("medical_records.id", ondelete="CASCADE"), nullable=False
    )
    file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("medical_files.id", ondelete="SET NULL"), nullable=True
    )
    accessor_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(16), nullable=False)
    ip_address: Mapped[str | None] = mapped_column(INET, nullable=True)
    accessed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
