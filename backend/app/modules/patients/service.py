"""Business logic for patient profiles, location, allergies, and emergency contacts."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.db.types import extract_lat_expr, extract_lng_expr, point_geog
from app.modules.auth.models import User
from app.modules.patients.models import Patient, PatientAllergy, PatientEmergencyContact
from app.modules.patients.schemas import (
    AllergyIn,
    AllergyOut,
    EmergencyContactIn,
    EmergencyContactOut,
    LocationOut,
    LocationUpdate,
    PatientProfileOut,
    PatientProfileUpdate,
)


def _utcnow() -> datetime:
    return datetime.now(UTC)


async def _get_patient_or_404(db: AsyncSession, user: User) -> Patient:
    patient = (
        await db.execute(
            select(Patient).where(Patient.user_id == user.id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None:
        raise NotFoundError(code="PATIENT_NOT_FOUND", message="Patient profile not found.")
    return patient


async def _extract_patient_coords(
    db: AsyncSession, patient_id: uuid.UUID
) -> tuple[float | None, float | None]:
    row = (
        await db.execute(
            select(
                extract_lat_expr(Patient.location),
                extract_lng_expr(Patient.location),
            ).where(Patient.id == patient_id, Patient.location.is_not(None))
        )
    ).first()
    if row is None:
        return None, None
    return float(row[0]), float(row[1])


async def get_patient_profile(db: AsyncSession, *, user: User) -> PatientProfileOut:
    patient = await _get_patient_or_404(db, user)
    lat, lng = await _extract_patient_coords(db, patient.id)
    allergies = (
        await db.execute(
            select(PatientAllergy)
            .where(PatientAllergy.patient_id == patient.id, PatientAllergy.deleted_at.is_(None))
            .order_by(PatientAllergy.created_at.asc())
        )
    ).scalars().all()
    contacts = (
        await db.execute(
            select(PatientEmergencyContact)
            .where(
                PatientEmergencyContact.patient_id == patient.id,
                PatientEmergencyContact.deleted_at.is_(None),
            )
            .order_by(PatientEmergencyContact.created_at.asc())
        )
    ).scalars().all()
    return PatientProfileOut(
        id=patient.id,
        user_id=patient.user_id,
        full_name=patient.full_name,
        date_of_birth=patient.date_of_birth,
        gender=patient.gender,
        blood_group=patient.blood_group,
        address_line1=patient.address_line1,
        city=patient.city,
        postal_code=patient.postal_code,
        lat=lat,
        lng=lng,
        medical_history_summary=patient.medical_history_summary,
        allergies=[AllergyOut.model_validate(item) for item in allergies],
        emergency_contacts=[EmergencyContactOut.model_validate(item) for item in contacts],
        created_at=patient.created_at,
        updated_at=patient.updated_at,
    )


async def update_patient_profile(
    db: AsyncSession, *, user: User, payload: PatientProfileUpdate
) -> PatientProfileOut:
    patient = await _get_patient_or_404(db, user)
    patient.full_name = payload.full_name
    patient.date_of_birth = payload.date_of_birth
    patient.gender = payload.gender
    patient.blood_group = payload.blood_group
    patient.address_line1 = payload.address_line1
    patient.city = payload.city
    patient.postal_code = payload.postal_code
    patient.medical_history_summary = payload.medical_history_summary
    patient.updated_at = _utcnow()
    await db.commit()
    return await get_patient_profile(db, user=user)


async def update_patient_location(
    db: AsyncSession, *, user: User, payload: LocationUpdate
) -> LocationOut:
    patient = await _get_patient_or_404(db, user)
    patient.location = point_geog(payload.lat, payload.lng)
    patient.updated_at = _utcnow()
    await db.commit()
    return LocationOut(lat=payload.lat, lng=payload.lng)


async def list_allergies(db: AsyncSession, *, user: User) -> list[AllergyOut]:
    patient = await _get_patient_or_404(db, user)
    rows = (
        await db.execute(
            select(PatientAllergy)
            .where(PatientAllergy.patient_id == patient.id, PatientAllergy.deleted_at.is_(None))
            .order_by(PatientAllergy.created_at.asc())
        )
    ).scalars().all()
    return [AllergyOut.model_validate(r) for r in rows]


async def create_allergy(
    db: AsyncSession, *, user: User, payload: AllergyIn
) -> AllergyOut:
    patient = await _get_patient_or_404(db, user)
    row = PatientAllergy(
        patient_id=patient.id,
        allergen=payload.allergen,
        reaction=payload.reaction,
        severity=payload.severity,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return AllergyOut.model_validate(row)


async def update_allergy(
    db: AsyncSession, *, user: User, allergy_id: uuid.UUID, payload: AllergyIn
) -> AllergyOut:
    patient = await _get_patient_or_404(db, user)
    row = (
        await db.execute(
            select(PatientAllergy).where(
                PatientAllergy.id == allergy_id,
                PatientAllergy.patient_id == patient.id,
                PatientAllergy.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError(code="ALLERGY_NOT_FOUND", message="Allergy record not found.")
    row.allergen = payload.allergen
    row.reaction = payload.reaction
    row.severity = payload.severity
    await db.commit()
    await db.refresh(row)
    return AllergyOut.model_validate(row)


async def delete_allergy(
    db: AsyncSession, *, user: User, allergy_id: uuid.UUID
) -> None:
    patient = await _get_patient_or_404(db, user)
    row = (
        await db.execute(
            select(PatientAllergy).where(
                PatientAllergy.id == allergy_id,
                PatientAllergy.patient_id == patient.id,
                PatientAllergy.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError(code="ALLERGY_NOT_FOUND", message="Allergy record not found.")
    row.deleted_at = _utcnow()
    await db.commit()


async def list_emergency_contacts(
    db: AsyncSession, *, user: User
) -> list[EmergencyContactOut]:
    patient = await _get_patient_or_404(db, user)
    rows = (
        await db.execute(
            select(PatientEmergencyContact)
            .where(
                PatientEmergencyContact.patient_id == patient.id,
                PatientEmergencyContact.deleted_at.is_(None),
            )
            .order_by(PatientEmergencyContact.created_at.asc())
        )
    ).scalars().all()
    return [EmergencyContactOut.model_validate(r) for r in rows]


async def create_emergency_contact(
    db: AsyncSession, *, user: User, payload: EmergencyContactIn
) -> EmergencyContactOut:
    patient = await _get_patient_or_404(db, user)
    row = PatientEmergencyContact(
        patient_id=patient.id,
        name=payload.name,
        relationship=payload.relationship,
        phone=payload.phone,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return EmergencyContactOut.model_validate(row)


async def update_emergency_contact(
    db: AsyncSession, *, user: User, contact_id: uuid.UUID, payload: EmergencyContactIn
) -> EmergencyContactOut:
    patient = await _get_patient_or_404(db, user)
    row = (
        await db.execute(
            select(PatientEmergencyContact).where(
                PatientEmergencyContact.id == contact_id,
                PatientEmergencyContact.patient_id == patient.id,
                PatientEmergencyContact.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError(
            code="EMERGENCY_CONTACT_NOT_FOUND", message="Emergency contact not found."
        )
    row.name = payload.name
    row.relationship = payload.relationship
    row.phone = payload.phone
    await db.commit()
    await db.refresh(row)
    return EmergencyContactOut.model_validate(row)


async def delete_emergency_contact(
    db: AsyncSession, *, user: User, contact_id: uuid.UUID
) -> None:
    patient = await _get_patient_or_404(db, user)
    row = (
        await db.execute(
            select(PatientEmergencyContact).where(
                PatientEmergencyContact.id == contact_id,
                PatientEmergencyContact.patient_id == patient.id,
                PatientEmergencyContact.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError(
            code="EMERGENCY_CONTACT_NOT_FOUND", message="Emergency contact not found."
        )
    row.deleted_at = _utcnow()
    await db.commit()
