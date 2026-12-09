"""Business logic for versioned prescriptions, immutable snapshots, and PDF export."""

import secrets
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.modules.appointments.models import Appointment
from app.modules.audit.service import record_audit_log
from app.modules.auth.models import User
from app.modules.chambers.models import Chamber
from app.modules.consultations.models import Consultation
from app.modules.doctors.models import Doctor
from app.modules.notifications.outbox import enqueue_outbox_event
from app.modules.patients.models import Patient
from app.modules.prescriptions.models import (
    Prescription,
    PrescriptionItem,
    PrescriptionVersion,
)
from app.modules.prescriptions.pdf import (
    PrescriptionPdfContext,
    PrescriptionPdfLineItem,
    build_prescription_pdf,
)
from app.modules.prescriptions.schemas import (
    PrescriptionAmendRequest,
    PrescriptionDraftRequest,
    PrescriptionItemIn,
    PrescriptionItemOut,
    PrescriptionOut,
    PrescriptionVersionOut,
)


def _generate_rx_number() -> str:
    stamp = datetime.now(UTC).strftime("%Y%m%d")
    suffix = secrets.token_hex(4).upper()
    return f"RX-{stamp}-{suffix}"


async def _get_doctor_for_user(db: AsyncSession, user_id: uuid.UUID) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.user_id == user_id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_PROFILE_NOT_FOUND", message="Doctor profile not found.")
    return doctor


async def _get_patient_for_user(db: AsyncSession, user_id: uuid.UUID) -> Patient:
    patient = (
        await db.execute(
            select(Patient).where(Patient.user_id == user_id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None:
        raise NotFoundError(code="PATIENT_PROFILE_NOT_FOUND", message="Patient profile not found.")
    return patient


async def _load_prescription(db: AsyncSession, prescription_id: uuid.UUID) -> Prescription:
    rx = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items), selectinload(Prescription.versions))
            .where(Prescription.id == prescription_id)
        )
    ).scalar_one_or_none()
    if rx is None:
        raise NotFoundError(code="PRESCRIPTION_NOT_FOUND", message="Prescription not found.")
    return rx


def _build_prescription_item(
    prescription_id: uuid.UUID, idx: int, item: PrescriptionItemIn
) -> PrescriptionItem:
    return PrescriptionItem(
        prescription_id=prescription_id,
        medicine_id=item.medicine_id,
        medicine_name=item.medicine_name,
        generic_name=item.generic_name,
        strength=item.strength,
        dosage_form=item.dosage_form,
        dosage=item.dosage,
        frequency=item.frequency,
        duration=item.duration,
        food_instruction=item.food_instruction,
        instructions=item.instructions,
        sort_order=idx,
    )


def _replace_items(rx: Prescription, items: list[PrescriptionItemIn]) -> None:
    rx.items.clear()
    for idx, item in enumerate(items):
        rx.items.append(_build_prescription_item(rx.id, idx, item))


def _build_snapshot(
    rx: Prescription, *, doctor: Doctor, patient: Patient, status: str, version: int
) -> dict[str, Any]:
    return {
        "prescription_id": str(rx.id),
        "number": rx.number,
        "status": status,
        "version": version,
        "doctor_id": str(doctor.id),
        "doctor_name": doctor.full_name,
        "doctor_verification_status": doctor.verification_status,
        "patient_id": str(patient.id),
        "patient_name": patient.full_name,
        "items": [
            {
                "medicine_id": str(item.medicine_id) if item.medicine_id else None,
                "medicine_name": item.medicine_name,
                "generic_name": item.generic_name,
                "strength": item.strength,
                "dosage_form": item.dosage_form,
                "dosage": item.dosage,
                "frequency": item.frequency,
                "duration": item.duration,
                "food_instruction": item.food_instruction,
                "instructions": item.instructions,
                "sort_order": item.sort_order,
            }
            for item in rx.items
        ],
    }


def _to_prescription_out(
    rx: Prescription, *, doctor: Doctor | None = None, patient: Patient | None = None
) -> PrescriptionOut:
    return PrescriptionOut(
        id=rx.id,
        consultation_id=rx.consultation_id,
        doctor_id=rx.doctor_id,
        patient_id=rx.patient_id,
        doctor_name=doctor.full_name if doctor else None,
        doctor_specialization=doctor.specialization if doctor else None,
        doctor_verification_status=doctor.verification_status if doctor else None,
        patient_name=patient.full_name if patient else None,
        number=rx.number,
        status=rx.status,  # type: ignore[arg-type]
        version=rx.version,
        issued_at=rx.issued_at,
        cancelled_at=rx.cancelled_at,
        created_at=rx.created_at,
        updated_at=rx.updated_at,
        items=[PrescriptionItemOut.model_validate(item) for item in rx.items],
    )


async def _hydrate_parties(
    db: AsyncSession, rx: Prescription
) -> tuple[Doctor, Patient]:
    doctor = (await db.execute(select(Doctor).where(Doctor.id == rx.doctor_id))).scalar_one()
    patient = (await db.execute(select(Patient).where(Patient.id == rx.patient_id))).scalar_one()
    return doctor, patient


async def create_draft_prescription(
    db: AsyncSession,
    *,
    user: User,
    consultation_id: uuid.UUID,
    payload: PrescriptionDraftRequest,
    ip_address: str | None,
) -> PrescriptionOut:
    """Create a mutable DRAFT prescription attached to a consultation."""
    doctor = await _get_doctor_for_user(db, user.id)
    consultation = (
        await db.execute(select(Consultation).where(Consultation.id == consultation_id))
    ).scalar_one_or_none()
    if consultation is None:
        raise NotFoundError(code="CONSULTATION_NOT_FOUND", message="Consultation not found.")
    if consultation.doctor_id != doctor.id:
        raise ForbiddenError(
            code="FORBIDDEN",
            message="Only the consulting doctor can create a prescription.",
        )

    rx = Prescription(
        consultation_id=consultation.id,
        doctor_id=doctor.id,
        patient_id=consultation.patient_id,
        number=_generate_rx_number(),
        status="DRAFT",
        version=0,
    )
    db.add(rx)
    await db.flush()
    for idx, item in enumerate(payload.items):
        db.add(_build_prescription_item(rx.id, idx, item))
    await db.flush()

    await record_audit_log(
        db,
        action="PRESCRIPTION_DRAFT_CREATED",
        resource_type="prescription",
        actor_user_id=user.id,
        resource_id=rx.id,
        metadata={"consultation_id": str(consultation.id), "items_count": len(payload.items)},
        ip_address=ip_address,
    )
    await db.commit()

    loaded = await _load_prescription(db, rx.id)
    doc, pat = await _hydrate_parties(db, loaded)
    return _to_prescription_out(loaded, doctor=doc, patient=pat)


async def update_draft_prescription(
    db: AsyncSession,
    *,
    user: User,
    prescription_id: uuid.UUID,
    payload: PrescriptionDraftRequest,
    ip_address: str | None,
) -> PrescriptionOut:
    """Edit a DRAFT prescription; rejects any in-place edits after issuance."""
    doctor = await _get_doctor_for_user(db, user.id)
    rx = await _load_prescription(db, prescription_id)
    if rx.doctor_id != doctor.id:
        raise ForbiddenError(
            code="FORBIDDEN",
            message="Only the authoring doctor can modify this prescription.",
        )
    if rx.status != "DRAFT":
        raise ConflictError(
            code="PRESCRIPTION_IMMUTABLE",
            message=(
                "Issued prescriptions cannot be modified directly; create an amendment instead."
            ),
        )

    _replace_items(rx, payload.items)
    await record_audit_log(
        db,
        action="PRESCRIPTION_DRAFT_UPDATED",
        resource_type="prescription",
        actor_user_id=user.id,
        resource_id=rx.id,
        metadata={"items_count": len(payload.items)},
        ip_address=ip_address,
    )
    await db.commit()

    loaded = await _load_prescription(db, rx.id)
    doc, pat = await _hydrate_parties(db, loaded)
    return _to_prescription_out(loaded, doctor=doc, patient=pat)


async def issue_prescription(
    db: AsyncSession,
    *,
    user: User,
    prescription_id: uuid.UUID,
    ip_address: str | None,
) -> PrescriptionOut:
    """Freeze a DRAFT prescription at version 1, write immutable snapshot, and emit outbox."""
    doctor = await _get_doctor_for_user(db, user.id)
    rx = await _load_prescription(db, prescription_id)
    if rx.doctor_id != doctor.id:
        raise ForbiddenError(
            code="FORBIDDEN",
            message="Only the authoring doctor can issue this prescription.",
        )
    if rx.status != "DRAFT":
        raise ConflictError(
            code="PRESCRIPTION_ALREADY_ISSUED",
            message=f"Prescription is already in status {rx.status}.",
        )
    if not rx.items:
        raise BadRequestError(
            code="PRESCRIPTION_EMPTY",
            message="Cannot issue a prescription without at least one medicine item.",
        )

    now = datetime.now(UTC)
    rx.status = "ISSUED"
    rx.version = 1
    rx.issued_at = now
    doc, pat = await _hydrate_parties(db, rx)
    snapshot = _build_snapshot(rx, doctor=doc, patient=pat, status="ISSUED", version=1)

    db.add(
        PrescriptionVersion(
            prescription_id=rx.id,
            version=1,
            snapshot=snapshot,
            created_by_user_id=user.id,
            reason="Initial prescription issue",
        )
    )
    enqueue_outbox_event(
        db,
        event_type="PrescriptionIssued",
        idempotency_key=f"rx:{rx.id}:v1:issued",
        payload={
            "prescription_id": str(rx.id),
            "prescription_number": rx.number,
            "version": 1,
            "doctor_id": str(doc.id),
            "doctor_name": doc.full_name,
            "patient_id": str(pat.id),
            "patient_user_id": str(pat.user_id),
        },
    )
    await record_audit_log(
        db,
        action="PRESCRIPTION_ISSUED",
        resource_type="prescription",
        actor_user_id=user.id,
        resource_id=rx.id,
        metadata={"version": 1, "number": rx.number},
        ip_address=ip_address,
    )
    await db.commit()

    loaded = await _load_prescription(db, rx.id)
    return _to_prescription_out(loaded, doctor=doc, patient=pat)


async def amend_prescription(
    db: AsyncSession,
    *,
    user: User,
    prescription_id: uuid.UUID,
    payload: PrescriptionAmendRequest,
    ip_address: str | None,
) -> PrescriptionOut:
    """Create a new immutable amended version while preserving prior snapshots."""
    doctor = await _get_doctor_for_user(db, user.id)
    rx = await _load_prescription(db, prescription_id)
    if rx.doctor_id != doctor.id:
        raise ForbiddenError(
            code="FORBIDDEN",
            message="Only the authoring doctor can amend this prescription.",
        )
    if rx.status not in ("ISSUED", "AMENDED"):
        raise ConflictError(
            code="PRESCRIPTION_NOT_AMENDABLE",
            message=f"Only ISSUED or AMENDED prescriptions can be amended (got {rx.status}).",
        )

    new_version = rx.version + 1
    rx.status = "AMENDED"
    rx.version = new_version
    _replace_items(rx, payload.items)
    await db.flush()

    doc, pat = await _hydrate_parties(db, rx)
    snapshot = _build_snapshot(
        rx, doctor=doc, patient=pat, status="AMENDED", version=new_version
    )
    db.add(
        PrescriptionVersion(
            prescription_id=rx.id,
            version=new_version,
            snapshot=snapshot,
            created_by_user_id=user.id,
            reason=payload.reason,
        )
    )
    enqueue_outbox_event(
        db,
        event_type="PrescriptionAmended",
        idempotency_key=f"rx:{rx.id}:v{new_version}:amended",
        payload={
            "prescription_id": str(rx.id),
            "prescription_number": rx.number,
            "version": new_version,
            "reason": payload.reason,
            "doctor_id": str(doc.id),
            "doctor_name": doc.full_name,
            "patient_id": str(pat.id),
            "patient_user_id": str(pat.user_id),
        },
    )
    await record_audit_log(
        db,
        action="PRESCRIPTION_AMENDED",
        resource_type="prescription",
        actor_user_id=user.id,
        resource_id=rx.id,
        metadata={"version": new_version, "reason": payload.reason},
        ip_address=ip_address,
    )
    await db.commit()

    loaded = await _load_prescription(db, rx.id)
    return _to_prescription_out(loaded, doctor=doc, patient=pat)


async def _authorize_prescription_viewer(
    db: AsyncSession, *, user: User, rx: Prescription
) -> tuple[Doctor, Patient]:
    doc, pat = await _hydrate_parties(db, rx)
    if user.role == "DOCTOR":
        doctor = await _get_doctor_for_user(db, user.id)
        if rx.doctor_id != doctor.id:
            raise ForbiddenError(
                code="FORBIDDEN",
                message="You cannot access another doctor's prescription.",
            )
        return doc, pat

    patient = await _get_patient_for_user(db, user.id)
    if rx.patient_id != patient.id or rx.status == "DRAFT":
        raise ForbiddenError(
            code="FORBIDDEN",
            message="You cannot access this prescription.",
        )
    return doc, pat


async def list_prescriptions_for_user(
    db: AsyncSession, *, user: User
) -> list[PrescriptionOut]:
    """List prescriptions owned by the patient (non-draft) or authored by the doctor."""
    stmt = select(Prescription).options(selectinload(Prescription.items)).order_by(
        Prescription.created_at.desc()
    )
    if user.role == "PATIENT":
        patient = await _get_patient_for_user(db, user.id)
        stmt = stmt.where(
            Prescription.patient_id == patient.id,
            Prescription.status != "DRAFT",
        )
    else:
        doctor = await _get_doctor_for_user(db, user.id)
        stmt = stmt.where(Prescription.doctor_id == doctor.id)

    rows = (await db.execute(stmt)).scalars().all()
    if not rows:
        return []

    doc_ids = {r.doctor_id for r in rows}
    pat_ids = {r.patient_id for r in rows}
    docs = {
        d.id: d
        for d in (await db.execute(select(Doctor).where(Doctor.id.in_(doc_ids)))).scalars().all()
    }
    pats = {
        p.id: p
        for p in (await db.execute(select(Patient).where(Patient.id.in_(pat_ids)))).scalars().all()
    }
    return [
        _to_prescription_out(r, doctor=docs.get(r.doctor_id), patient=pats.get(r.patient_id))
        for r in rows
    ]


async def get_prescription(
    db: AsyncSession, *, user: User, prescription_id: uuid.UUID
) -> PrescriptionOut:
    """Return a single authorized prescription."""
    rx = await _load_prescription(db, prescription_id)
    doc, pat = await _authorize_prescription_viewer(db, user=user, rx=rx)
    return _to_prescription_out(rx, doctor=doc, patient=pat)


async def list_prescription_versions(
    db: AsyncSession, *, user: User, prescription_id: uuid.UUID
) -> list[PrescriptionVersionOut]:
    """Return immutable version history for a prescription."""
    rx = await _load_prescription(db, prescription_id)
    await _authorize_prescription_viewer(db, user=user, rx=rx)
    return [PrescriptionVersionOut.model_validate(v) for v in rx.versions]


async def render_prescription_pdf(
    db: AsyncSession, *, user: User, prescription_id: uuid.UUID, ip_address: str | None
) -> tuple[bytes, str]:
    """Generate a prescription PDF if authorized and issued/amended."""
    rx = await _load_prescription(db, prescription_id)
    doc, pat = await _authorize_prescription_viewer(db, user=user, rx=rx)
    if rx.status == "DRAFT":
        raise ConflictError(
            code="PRESCRIPTION_DRAFT",
            message="Draft prescriptions cannot be exported as PDF until issued.",
        )

    consultation = (
        await db.execute(
            select(Consultation)
            .options(selectinload(Consultation.diagnoses))
            .where(Consultation.id == rx.consultation_id)
        )
    ).scalar_one()
    appt = (
        await db.execute(select(Appointment).where(Appointment.id == consultation.appointment_id))
    ).scalar_one_or_none()
    chamber = (
        await db.execute(select(Chamber).where(Chamber.id == appt.chamber_id))
    ).scalar_one_or_none() if appt else None

    ctx = PrescriptionPdfContext(
        number=rx.number,
        status=rx.status,
        version=rx.version,
        issued_at=rx.issued_at,
        doctor_name=doc.full_name,
        doctor_specialization=doc.specialization,
        doctor_verification_status=doc.verification_status,
        registration_number=doc.registration_number,
        registration_council=doc.registration_council,
        chamber_name=chamber.name if chamber else None,
        chamber_address=chamber.address_line1 if chamber else None,
        chamber_phone=chamber.phone if chamber else None,
        patient_name=pat.full_name,
        chief_complaint=consultation.chief_complaint,
        diagnoses=[
            f"{d.description}" + (f" [{d.icd10_code}]" if d.icd10_code else "")
            for d in consultation.diagnoses
        ],
        items=[
            PrescriptionPdfLineItem(
                medicine_name=i.medicine_name,
                generic_name=i.generic_name,
                strength=i.strength,
                dosage_form=i.dosage_form,
                dosage=i.dosage,
                frequency=i.frequency,
                duration=i.duration,
                food_instruction=i.food_instruction,
                instructions=i.instructions,
            )
            for i in rx.items
        ],
    )
    pdf_bytes = build_prescription_pdf(ctx)
    await record_audit_log(
        db,
        action="PRESCRIPTION_PDF_DOWNLOADED",
        resource_type="prescription",
        actor_user_id=user.id,
        resource_id=rx.id,
        metadata={"version": rx.version},
        ip_address=ip_address,
    )
    await db.commit()
    filename = f"prescription-{rx.number}-v{rx.version}.pdf"
    return pdf_bytes, filename
