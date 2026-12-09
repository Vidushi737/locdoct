"""Business logic for clinical consultations and diagnoses."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.modules.appointments.models import Appointment
from app.modules.audit.service import record_audit_log
from app.modules.auth.models import User
from app.modules.consultations.models import Consultation, Diagnosis
from app.modules.consultations.schemas import (
    ConsultationCreateRequest,
    ConsultationOut,
    ConsultationUpdateRequest,
    DiagnosisOut,
)
from app.modules.doctors.models import Doctor
from app.modules.patients.models import Patient


async def _get_doctor_for_user(db: AsyncSession, user_id: uuid.UUID) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.user_id == user_id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_PROFILE_NOT_FOUND", message="Doctor profile not found.")
    return doctor


def _to_consultation_out(consultation: Consultation) -> ConsultationOut:
    return ConsultationOut(
        id=consultation.id,
        appointment_id=consultation.appointment_id,
        doctor_id=consultation.doctor_id,
        patient_id=consultation.patient_id,
        chief_complaint=consultation.chief_complaint,
        symptoms=consultation.symptoms,
        observations=consultation.observations,
        notes=consultation.notes,
        follow_up_recommendation=consultation.follow_up_recommendation,
        follow_up_date=consultation.follow_up_date,
        consulted_at=consultation.consulted_at,
        created_at=consultation.created_at,
        updated_at=consultation.updated_at,
        diagnoses=[DiagnosisOut.model_validate(d) for d in consultation.diagnoses],
    )


async def create_consultation(
    db: AsyncSession,
    *,
    user: User,
    appointment_id: uuid.UUID,
    payload: ConsultationCreateRequest,
    ip_address: str | None,
) -> ConsultationOut:
    """Create a consultation linked to a CONFIRMED or COMPLETED appointment."""
    doctor = await _get_doctor_for_user(db, user.id)
    appt = (
        await db.execute(select(Appointment).where(Appointment.id == appointment_id))
    ).scalar_one_or_none()
    if appt is None:
        raise NotFoundError(code="APPOINTMENT_NOT_FOUND", message="Appointment not found.")
    if appt.doctor_id != doctor.id:
        raise ForbiddenError(
            code="FORBIDDEN",
            message="Only the assigned doctor can create a consultation for this appointment.",
        )
    if appt.status not in ("CONFIRMED", "COMPLETED"):
        raise ConflictError(
            code="INVALID_APPOINTMENT_STATUS",
            message=(
                f"Consultations require a CONFIRMED or COMPLETED appointment (got {appt.status})."
            ),
        )

    existing = (
        await db.execute(
            select(Consultation.id).where(Consultation.appointment_id == appointment_id)
        )
    ).first()
    if existing is not None:
        raise ConflictError(
            code="CONSULTATION_ALREADY_EXISTS",
            message="A consultation already exists for this appointment.",
        )

    consultation = Consultation(
        appointment_id=appt.id,
        doctor_id=doctor.id,
        patient_id=appt.patient_id,
        chief_complaint=payload.chief_complaint,
        symptoms=payload.symptoms,
        observations=payload.observations,
        notes=payload.notes,
        follow_up_recommendation=payload.follow_up_recommendation,
        follow_up_date=payload.follow_up_date,
        consulted_at=datetime.now(UTC),
    )
    db.add(consultation)
    await db.flush()

    for diag in payload.diagnoses:
        db.add(
            Diagnosis(
                consultation_id=consultation.id,
                description=diag.description,
                icd10_code=diag.icd10_code,
                diagnosis_type=diag.diagnosis_type,
            )
        )
    await db.flush()

    await record_audit_log(
        db,
        action="CONSULTATION_CREATED",
        resource_type="consultation",
        actor_user_id=user.id,
        resource_id=consultation.id,
        metadata={"appointment_id": str(appt.id), "diagnoses_count": len(payload.diagnoses)},
        ip_address=ip_address,
    )
    await db.commit()

    loaded = (
        await db.execute(
            select(Consultation)
            .options(selectinload(Consultation.diagnoses))
            .where(Consultation.id == consultation.id)
        )
    ).scalar_one()
    return _to_consultation_out(loaded)


async def update_consultation(
    db: AsyncSession,
    *,
    user: User,
    consultation_id: uuid.UUID,
    payload: ConsultationUpdateRequest,
    ip_address: str | None,
) -> ConsultationOut:
    """Update consultation notes and diagnoses authored by the consulting doctor."""
    doctor = await _get_doctor_for_user(db, user.id)
    consultation = (
        await db.execute(
            select(Consultation)
            .options(selectinload(Consultation.diagnoses))
            .where(Consultation.id == consultation_id)
        )
    ).scalar_one_or_none()
    if consultation is None:
        raise NotFoundError(code="CONSULTATION_NOT_FOUND", message="Consultation not found.")
    if consultation.doctor_id != doctor.id:
        raise ForbiddenError(
            code="FORBIDDEN",
            message="Only the consulting doctor can update this consultation.",
        )

    consultation.chief_complaint = payload.chief_complaint
    consultation.symptoms = payload.symptoms
    consultation.observations = payload.observations
    consultation.notes = payload.notes
    consultation.follow_up_recommendation = payload.follow_up_recommendation
    consultation.follow_up_date = payload.follow_up_date
    consultation.diagnoses.clear()
    await db.flush()

    for diag in payload.diagnoses:
        consultation.diagnoses.append(
            Diagnosis(
                consultation_id=consultation.id,
                description=diag.description,
                icd10_code=diag.icd10_code,
                diagnosis_type=diag.diagnosis_type,
            )
        )

    await record_audit_log(
        db,
        action="CONSULTATION_UPDATED",
        resource_type="consultation",
        actor_user_id=user.id,
        resource_id=consultation.id,
        ip_address=ip_address,
    )
    await db.commit()

    loaded = (
        await db.execute(
            select(Consultation)
            .options(selectinload(Consultation.diagnoses))
            .where(Consultation.id == consultation.id)
        )
    ).scalar_one()
    return _to_consultation_out(loaded)


async def _authorize_consultation_reader(
    db: AsyncSession, *, user: User, consultation: Consultation
) -> None:
    if user.role == "DOCTOR":
        doctor = await _get_doctor_for_user(db, user.id)
        if consultation.doctor_id != doctor.id:
            raise ForbiddenError(
                code="FORBIDDEN", message="You cannot access another doctor's consultation."
            )
        return
    patient = (
        await db.execute(
            select(Patient).where(Patient.user_id == user.id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None or consultation.patient_id != patient.id:
        raise ForbiddenError(
            code="FORBIDDEN", message="You cannot access another patient's consultation."
        )


async def get_consultation(
    db: AsyncSession, *, user: User, consultation_id: uuid.UUID
) -> ConsultationOut:
    """Fetch a consultation by ID if the caller is the doctor or patient."""
    consultation = (
        await db.execute(
            select(Consultation)
            .options(selectinload(Consultation.diagnoses))
            .where(Consultation.id == consultation_id)
        )
    ).scalar_one_or_none()
    if consultation is None:
        raise NotFoundError(code="CONSULTATION_NOT_FOUND", message="Consultation not found.")
    await _authorize_consultation_reader(db, user=user, consultation=consultation)
    return _to_consultation_out(consultation)


async def get_consultation_by_appointment(
    db: AsyncSession, *, user: User, appointment_id: uuid.UUID
) -> ConsultationOut:
    """Fetch consultation by appointment ID for the consulting doctor or patient."""
    consultation = (
        await db.execute(
            select(Consultation)
            .options(selectinload(Consultation.diagnoses))
            .where(Consultation.appointment_id == appointment_id)
        )
    ).scalar_one_or_none()
    if consultation is None:
        raise NotFoundError(
            code="CONSULTATION_NOT_FOUND",
            message="No consultation exists for this appointment yet.",
        )
    await _authorize_consultation_reader(db, user=user, consultation=consultation)
    return _to_consultation_out(consultation)
