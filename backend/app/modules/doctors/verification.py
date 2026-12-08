"""Pluggable doctor verification provider interface and off-platform manual provider."""

from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError, ConflictError
from app.modules.audit.service import record_audit_log
from app.modules.doctors.models import Doctor, DoctorVerificationDocument


def _utcnow() -> datetime:
    return datetime.now(UTC)


class VerificationProvider(Protocol):
    """Provider interface for doctor credential verification without an admin role."""

    async def submit_for_verification(
        self, db: AsyncSession, *, doctor: Doctor, ip_address: str | None = None
    ) -> Doctor: ...

    async def approve(
        self,
        db: AsyncSession,
        *,
        doctor: Doctor,
        notes: str | None,
        actor_label: str,
    ) -> Doctor: ...

    async def reject(
        self,
        db: AsyncSession,
        *,
        doctor: Doctor,
        notes: str,
        actor_label: str,
    ) -> Doctor: ...


class ManualOffPlatformProvider:
    """Default verification provider executed off-platform via secured operator CLI."""

    async def submit_for_verification(
        self, db: AsyncSession, *, doctor: Doctor, ip_address: str | None = None
    ) -> Doctor:
        if doctor.verification_status == "VERIFIED":
            raise ConflictError(
                code="ALREADY_VERIFIED",
                message="Doctor profile is already verified.",
            )

        missing: list[str] = []
        if not doctor.specialization.strip():
            missing.append("specialization")
        if not (doctor.registration_number or "").strip():
            missing.append("registration_number")
        if not (doctor.registration_council or "").strip():
            missing.append("registration_council")

        doc_count = (
            await db.execute(
                select(func.count(DoctorVerificationDocument.id)).where(
                    DoctorVerificationDocument.doctor_id == doctor.id,
                    DoctorVerificationDocument.deleted_at.is_(None),
                )
            )
        ).scalar_one()
        if doc_count < 1:
            missing.append("verification_documents")

        if missing:
            raise BadRequestError(
                code="INCOMPLETE_PROFILE",
                message=(
                    "Complete required fields and upload at least one document "
                    "before submitting: " + ", ".join(missing)
                ),
            )

        doctor.verification_status = "PENDING"
        doctor.updated_at = _utcnow()
        await record_audit_log(
            db,
            action="DOCTOR_VERIFICATION_SUBMITTED",
            resource_type="doctor",
            actor_user_id=doctor.user_id,
            resource_id=doctor.id,
            metadata={"document_count": doc_count},
            ip_address=ip_address,
        )
        await db.commit()
        await db.refresh(doctor)
        return doctor

    async def approve(
        self,
        db: AsyncSession,
        *,
        doctor: Doctor,
        notes: str | None,
        actor_label: str,
    ) -> Doctor:
        now = _utcnow()
        doctor.verification_status = "VERIFIED"
        doctor.verified_at = now
        doctor.verification_notes = notes
        doctor.updated_at = now
        await record_audit_log(
            db,
            action="DOCTOR_VERIFICATION_APPROVED",
            resource_type="doctor",
            actor_label=actor_label,
            resource_id=doctor.id,
            metadata={"notes": notes or ""},
        )
        await db.commit()
        await db.refresh(doctor)
        return doctor

    async def reject(
        self,
        db: AsyncSession,
        *,
        doctor: Doctor,
        notes: str,
        actor_label: str,
    ) -> Doctor:
        if not notes.strip():
            raise BadRequestError(
                code="REJECTION_NOTES_REQUIRED",
                message="Rejection notes are required when rejecting verification.",
            )
        now = _utcnow()
        doctor.verification_status = "REJECTED"
        doctor.verified_at = None
        doctor.verification_notes = notes.strip()
        doctor.updated_at = now
        await record_audit_log(
            db,
            action="DOCTOR_VERIFICATION_REJECTED",
            resource_type="doctor",
            actor_label=actor_label,
            resource_id=doctor.id,
            metadata={"notes": notes.strip()},
        )
        await db.commit()
        await db.refresh(doctor)
        return doctor
