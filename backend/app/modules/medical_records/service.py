"""Business logic, relationship-based access policy, and fail-closed access logging."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.errors import ForbiddenError, NotFoundError
from app.core.storage import (
    DOCUMENT_ALLOWED_MIMES,
    MalwareScanner,
    StorageBackend,
    generate_storage_key,
    validate_upload_bytes,
)
from app.db.files import StoredFile
from app.modules.appointments.models import Appointment
from app.modules.audit.service import record_audit_log
from app.modules.auth.models import User
from app.modules.consultations.models import Consultation
from app.modules.doctors.models import Doctor
from app.modules.medical_records.models import (
    MedicalFile,
    MedicalRecord,
    MedicalRecordAccessLog,
)
from app.modules.medical_records.schemas import (
    DoctorPatientAllergyOut,
    DoctorPatientListItemOut,
    DoctorPatientSummaryOut,
    MedicalFileOut,
    MedicalRecordAccessLogOut,
    MedicalRecordCreateRequest,
    MedicalRecordOut,
    MedicalRecordSharingUpdate,
)
from app.modules.patients.models import Patient
from app.modules.prescriptions.models import Prescription


async def _get_patient_for_user(db: AsyncSession, user_id: uuid.UUID) -> Patient:
    patient = (
        await db.execute(
            select(Patient).where(Patient.user_id == user_id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None:
        raise NotFoundError(code="PATIENT_PROFILE_NOT_FOUND", message="Patient profile not found.")
    return patient


async def _get_doctor_for_user(db: AsyncSession, user_id: uuid.UUID) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.user_id == user_id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_PROFILE_NOT_FOUND", message="Doctor profile not found.")
    return doctor


async def _doctor_has_relationship(
    db: AsyncSession, *, doctor_id: uuid.UUID, patient_id: uuid.UUID
) -> bool:
    appt_match = (
        await db.execute(
            select(Appointment.id).where(
                Appointment.doctor_id == doctor_id,
                Appointment.patient_id == patient_id,
                Appointment.status.in_(("CONFIRMED", "COMPLETED")),
            )
        )
    ).first()
    if appt_match is not None:
        return True
    consult_match = (
        await db.execute(
            select(Consultation.id).where(
                Consultation.doctor_id == doctor_id,
                Consultation.patient_id == patient_id,
            )
        )
    ).first()
    return consult_match is not None


async def can_access_patient_records(
    db: AsyncSession,
    *,
    user: User,
    patient_id: uuid.UUID,
    record: MedicalRecord | None = None,
) -> bool:
    """Central authorization policy enforcing patient ownership and doctor relationship."""
    if user.role == "PATIENT":
        patient = (
            await db.execute(
                select(Patient).where(Patient.user_id == user.id, Patient.deleted_at.is_(None))
            )
        ).scalar_one_or_none()
        return patient is not None and patient.id == patient_id

    if user.role == "DOCTOR":
        doctor = (
            await db.execute(
                select(Doctor).where(Doctor.user_id == user.id, Doctor.deleted_at.is_(None))
            )
        ).scalar_one_or_none()
        if doctor is None:
            return False
        if not await _doctor_has_relationship(db, doctor_id=doctor.id, patient_id=patient_id):
            return False
        if record is not None and record.is_private:
            return (
                record.recorded_by_user_id == user.id
                or str(doctor.id) in record.shared_with_doctor_ids
            )
        return True

    return False


async def _require_record_access(
    db: AsyncSession, *, user: User, record: MedicalRecord
) -> None:
    allowed = await can_access_patient_records(
        db, user=user, patient_id=record.patient_id, record=record
    )
    if not allowed:
        raise ForbiddenError(
            code="FORBIDDEN",
            message="You do not have permission to access this medical record.",
        )


def _to_file_out(item: MedicalFile, *, api_v1_prefix: str) -> MedicalFileOut:
    sf = item.stored_file
    return MedicalFileOut(
        id=item.id,
        record_id=item.record_id,
        original_filename=sf.original_filename,
        mime_type=sf.mime_type,
        size_bytes=sf.size_bytes,
        sha256=sf.sha256,
        uploaded_by_user_id=item.uploaded_by_user_id,
        created_at=item.created_at,
        download_url=f"{api_v1_prefix}/files/{item.id}/download",
    )


def _to_record_out(record: MedicalRecord, *, api_v1_prefix: str) -> MedicalRecordOut:
    active_files = [
        _to_file_out(f, api_v1_prefix=api_v1_prefix)
        for f in record.files
        if f.deleted_at is None and f.stored_file.deleted_at is None
    ]
    return MedicalRecordOut(
        id=record.id,
        patient_id=record.patient_id,
        record_type=record.record_type,  # type: ignore[arg-type]
        title=record.title,
        description=record.description,
        recorded_by_user_id=record.recorded_by_user_id,
        source=record.source,  # type: ignore[arg-type]
        is_private=record.is_private,
        shared_with_doctor_ids=list(record.shared_with_doctor_ids),
        created_at=record.created_at,
        updated_at=record.updated_at,
        files=active_files,
    )


async def _log_access(
    db: AsyncSession,
    *,
    record_id: uuid.UUID,
    user: User,
    action: str,
    ip_address: str | None,
    file_id: uuid.UUID | None = None,
) -> None:
    # Fail closed: access log flush is part of the same DB transaction before returning bytes.
    db.add(
        MedicalRecordAccessLog(
            record_id=record_id,
            file_id=file_id,
            accessor_user_id=user.id,
            action=action,
            ip_address=ip_address,
        )
    )
    await db.flush()


async def create_medical_record(
    db: AsyncSession,
    *,
    user: User,
    payload: MedicalRecordCreateRequest,
    api_v1_prefix: str,
    ip_address: str | None,
) -> MedicalRecordOut:
    """Create a patient-owned medical record."""
    patient = await _get_patient_for_user(db, user.id)
    record = MedicalRecord(
        patient_id=patient.id,
        record_type=payload.record_type,
        title=payload.title,
        description=payload.description,
        recorded_by_user_id=user.id,
        source="PATIENT_UPLOAD",
        is_private=payload.is_private,
        shared_with_doctor_ids=[str(doc_id) for doc_id in payload.shared_with_doctor_ids],
    )
    db.add(record)
    await db.flush()
    await _log_access(
        db, record_id=record.id, user=user, action="UPLOAD", ip_address=ip_address
    )
    await record_audit_log(
        db,
        action="MEDICAL_RECORD_CREATED",
        resource_type="medical_record",
        actor_user_id=user.id,
        resource_id=record.id,
        metadata={"is_private": record.is_private, "record_type": record.record_type},
        ip_address=ip_address,
    )
    await db.commit()

    loaded = (
        await db.execute(
            select(MedicalRecord)
            .options(selectinload(MedicalRecord.files).selectinload(MedicalFile.stored_file))
            .where(MedicalRecord.id == record.id)
        )
    ).scalar_one()
    return _to_record_out(loaded, api_v1_prefix=api_v1_prefix)


async def list_patient_own_records(
    db: AsyncSession, *, user: User, api_v1_prefix: str
) -> list[MedicalRecordOut]:
    """List active records belonging to the authenticated patient."""
    patient = await _get_patient_for_user(db, user.id)
    rows = (
        await db.execute(
            select(MedicalRecord)
            .options(selectinload(MedicalRecord.files).selectinload(MedicalFile.stored_file))
            .where(MedicalRecord.patient_id == patient.id, MedicalRecord.deleted_at.is_(None))
            .order_by(MedicalRecord.created_at.desc())
        )
    ).scalars().all()
    return [_to_record_out(row, api_v1_prefix=api_v1_prefix) for row in rows]


async def get_medical_record(
    db: AsyncSession,
    *,
    user: User,
    record_id: uuid.UUID,
    api_v1_prefix: str,
    ip_address: str | None,
) -> MedicalRecordOut:
    """Fetch a single record under central access policy and write fail-closed VIEW log."""
    record = (
        await db.execute(
            select(MedicalRecord)
            .options(selectinload(MedicalRecord.files).selectinload(MedicalFile.stored_file))
            .where(MedicalRecord.id == record_id, MedicalRecord.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if record is None:
        raise NotFoundError(code="MEDICAL_RECORD_NOT_FOUND", message="Medical record not found.")

    await _require_record_access(db, user=user, record=record)
    await _log_access(
        db, record_id=record.id, user=user, action="VIEW", ip_address=ip_address
    )
    await db.commit()
    return _to_record_out(record, api_v1_prefix=api_v1_prefix)


async def update_record_sharing(
    db: AsyncSession,
    *,
    user: User,
    record_id: uuid.UUID,
    payload: MedicalRecordSharingUpdate,
    api_v1_prefix: str,
    ip_address: str | None,
) -> MedicalRecordOut:
    """Update private status and doctor sharing allowlist for the owning patient."""
    patient = await _get_patient_for_user(db, user.id)
    record = (
        await db.execute(
            select(MedicalRecord)
            .options(selectinload(MedicalRecord.files).selectinload(MedicalFile.stored_file))
            .where(MedicalRecord.id == record_id, MedicalRecord.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if record is None:
        raise NotFoundError(code="MEDICAL_RECORD_NOT_FOUND", message="Medical record not found.")
    if record.patient_id != patient.id:
        raise ForbiddenError(code="FORBIDDEN", message="Only the patient can change sharing.")

    record.is_private = payload.is_private
    record.shared_with_doctor_ids = [str(doc_id) for doc_id in payload.shared_with_doctor_ids]
    await record_audit_log(
        db,
        action="MEDICAL_RECORD_SHARING_UPDATED",
        resource_type="medical_record",
        actor_user_id=user.id,
        resource_id=record.id,
        metadata={
            "is_private": record.is_private,
            "shared_count": len(record.shared_with_doctor_ids),
        },
        ip_address=ip_address,
    )
    await db.commit()
    return _to_record_out(record, api_v1_prefix=api_v1_prefix)


async def upload_medical_record_file(
    db: AsyncSession,
    *,
    user: User,
    record_id: uuid.UUID,
    filename: str | None,
    data: bytes,
    storage: StorageBackend,
    scanner: MalwareScanner | None,
    settings: Settings,
    ip_address: str | None,
) -> MedicalFileOut:
    """Validate, scan, store privately, and attach a document to a medical record."""
    patient = await _get_patient_for_user(db, user.id)
    record = (
        await db.execute(
            select(MedicalRecord).where(
                MedicalRecord.id == record_id, MedicalRecord.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if record is None:
        raise NotFoundError(code="MEDICAL_RECORD_NOT_FOUND", message="Medical record not found.")
    if record.patient_id != patient.id:
        raise ForbiddenError(
            code="FORBIDDEN", message="Only the owning patient can upload files to this record."
        )

    validated = await validate_upload_bytes(
        data=data,
        filename=filename,
        allowed_mimes=DOCUMENT_ALLOWED_MIMES,
        max_mb=settings.max_upload_mb,
        scanner=scanner,
    )
    storage_key = generate_storage_key(f"medical-records/{patient.id}", validated.extension)
    await storage.put_bytes(key=storage_key, data=validated.data)

    stored_file = StoredFile(
        uploaded_by_user_id=user.id,
        storage_backend=storage.backend_name,
        storage_key=storage_key,
        original_filename=validated.original_filename,
        mime_type=validated.mime_type,
        size_bytes=validated.size_bytes,
        sha256=validated.sha256,
    )
    db.add(stored_file)
    await db.flush()

    med_file = MedicalFile(
        record_id=record.id,
        stored_file_id=stored_file.id,
        uploaded_by_user_id=user.id,
    )
    db.add(med_file)
    await db.flush()

    await _log_access(
        db,
        record_id=record.id,
        file_id=med_file.id,
        user=user,
        action="UPLOAD",
        ip_address=ip_address,
    )
    await db.commit()

    loaded = (
        await db.execute(
            select(MedicalFile)
            .options(selectinload(MedicalFile.stored_file))
            .where(MedicalFile.id == med_file.id)
        )
    ).scalar_one()
    return _to_file_out(loaded, api_v1_prefix=settings.api_v1_prefix)


async def download_medical_file(
    db: AsyncSession,
    *,
    user: User,
    file_id: uuid.UUID,
    storage: StorageBackend,
    ip_address: str | None,
) -> tuple[bytes, str, str]:
    """Enforce policy, write fail-closed DOWNLOAD access log, and stream private bytes."""
    med_file = (
        await db.execute(
            select(MedicalFile)
            .options(
                selectinload(MedicalFile.stored_file),
                selectinload(MedicalFile.record),
            )
            .where(MedicalFile.id == file_id, MedicalFile.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if (
        med_file is None
        or med_file.record.deleted_at is not None
        or med_file.stored_file.deleted_at is not None
    ):
        raise NotFoundError(code="MEDICAL_FILE_NOT_FOUND", message="Medical file not found.")

    await _require_record_access(db, user=user, record=med_file.record)
    await _log_access(
        db,
        record_id=med_file.record_id,
        file_id=med_file.id,
        user=user,
        action="DOWNLOAD",
        ip_address=ip_address,
    )
    await db.commit()

    payload_bytes = await storage.get_bytes(key=med_file.stored_file.storage_key)
    return (
        payload_bytes,
        med_file.stored_file.mime_type,
        med_file.stored_file.original_filename,
    )


async def soft_delete_medical_record(
    db: AsyncSession,
    *,
    user: User,
    record_id: uuid.UUID,
    ip_address: str | None,
) -> None:
    """Soft-delete a patient's own medical record and log the DELETE event."""
    patient = await _get_patient_for_user(db, user.id)
    record = (
        await db.execute(
            select(MedicalRecord).where(
                MedicalRecord.id == record_id, MedicalRecord.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if record is None:
        raise NotFoundError(code="MEDICAL_RECORD_NOT_FOUND", message="Medical record not found.")
    if record.patient_id != patient.id:
        raise ForbiddenError(
            code="FORBIDDEN", message="Only the patient can delete their medical record."
        )

    record.deleted_at = datetime.now(UTC)
    await _log_access(
        db, record_id=record.id, user=user, action="DELETE", ip_address=ip_address
    )
    await record_audit_log(
        db,
        action="MEDICAL_RECORD_DELETED",
        resource_type="medical_record",
        actor_user_id=user.id,
        resource_id=record.id,
        ip_address=ip_address,
    )
    await db.commit()


async def list_patient_access_logs(
    db: AsyncSession, *, user: User
) -> list[MedicalRecordAccessLogOut]:
    """List every access log for the authenticated patient's medical records."""
    patient = await _get_patient_for_user(db, user.id)
    stmt = (
        select(MedicalRecordAccessLog, MedicalRecord.title, User.email, User.role)
        .join(MedicalRecord, MedicalRecord.id == MedicalRecordAccessLog.record_id)
        .join(User, User.id == MedicalRecordAccessLog.accessor_user_id)
        .where(MedicalRecord.patient_id == patient.id)
        .order_by(MedicalRecordAccessLog.accessed_at.desc())
        .limit(100)
    )
    rows = (await db.execute(stmt)).all()
    return [
        MedicalRecordAccessLogOut(
            id=log.id,
            record_id=log.record_id,
            record_title=title,
            file_id=log.file_id,
            accessor_user_id=log.accessor_user_id,
            accessor_email=email,
            accessor_role=role,
            action=log.action,  # type: ignore[arg-type]
            ip_address=str(log.ip_address) if log.ip_address else None,
            accessed_at=log.accessed_at,
        )
        for log, title, email, role in rows
    ]


async def list_doctor_patients(
    db: AsyncSession, *, user: User
) -> list[DoctorPatientListItemOut]:
    """List patients with whom the doctor has a CONFIRMED/COMPLETED relationship."""
    doctor = await _get_doctor_for_user(db, user.id)
    stmt = (
        select(Patient, func.max(Appointment.created_at))
        .outerjoin(
            Appointment,
            (Appointment.patient_id == Patient.id)
            & (Appointment.doctor_id == doctor.id)
            & (Appointment.status.in_(("CONFIRMED", "COMPLETED"))),
        )
        .outerjoin(
            Consultation,
            (Consultation.patient_id == Patient.id) & (Consultation.doctor_id == doctor.id),
        )
        .where(
            Patient.deleted_at.is_(None),
            or_(Appointment.id.is_not(None), Consultation.id.is_not(None)),
        )
        .group_by(Patient.id)
        .order_by(Patient.full_name.asc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        DoctorPatientListItemOut(
            patient_id=pat.id,
            full_name=pat.full_name,
            gender=pat.gender,
            blood_group=pat.blood_group,
            last_appointment_at=last_dt,
        )
        for pat, last_dt in rows
    ]


async def get_doctor_patient_summary(
    db: AsyncSession,
    *,
    user: User,
    patient_id: uuid.UUID,
    api_v1_prefix: str,
    ip_address: str | None,
) -> DoctorPatientSummaryOut:
    """Return authorized clinical summary and visible records for a doctor's patient."""
    doctor = await _get_doctor_for_user(db, user.id)
    if not await _doctor_has_relationship(db, doctor_id=doctor.id, patient_id=patient_id):
        raise ForbiddenError(
            code="FORBIDDEN",
            message="You do not have an authorized care relationship with this patient.",
        )

    patient = (
        await db.execute(
            select(Patient)
            .options(selectinload(Patient.allergies))
            .where(Patient.id == patient_id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None:
        raise NotFoundError(code="PATIENT_PROFILE_NOT_FOUND", message="Patient not found.")

    consult_count = (
        await db.execute(
            select(func.count(Consultation.id)).where(
                Consultation.patient_id == patient.id,
                Consultation.doctor_id == doctor.id,
            )
        )
    ).scalar_one()
    rx_count = (
        await db.execute(
            select(func.count(Prescription.id)).where(
                Prescription.patient_id == patient.id,
                Prescription.doctor_id == doctor.id,
            )
        )
    ).scalar_one()

    records = await list_doctor_visible_patient_records(
        db,
        user=user,
        patient_id=patient.id,
        api_v1_prefix=api_v1_prefix,
        ip_address=ip_address,
    )
    return DoctorPatientSummaryOut(
        patient_id=patient.id,
        full_name=patient.full_name,
        date_of_birth=patient.date_of_birth,
        gender=patient.gender,
        blood_group=patient.blood_group,
        medical_history_summary=patient.medical_history_summary,
        allergies=[
            DoctorPatientAllergyOut(
                allergen=a.allergen, reaction=a.reaction, severity=a.severity
            )
            for a in patient.allergies
        ],
        consultation_count=int(consult_count or 0),
        prescription_count=int(rx_count or 0),
        accessible_records=records,
    )


async def list_doctor_visible_patient_records(
    db: AsyncSession,
    *,
    user: User,
    patient_id: uuid.UUID,
    api_v1_prefix: str,
    ip_address: str | None,
) -> list[MedicalRecordOut]:
    """Return records visible to an authorized doctor and write VIEW logs for each."""
    doctor = await _get_doctor_for_user(db, user.id)
    if not await _doctor_has_relationship(db, doctor_id=doctor.id, patient_id=patient_id):
        raise ForbiddenError(
            code="FORBIDDEN",
            message="You do not have an authorized care relationship with this patient.",
        )

    all_rows = (
        await db.execute(
            select(MedicalRecord)
            .options(selectinload(MedicalRecord.files).selectinload(MedicalFile.stored_file))
            .where(MedicalRecord.patient_id == patient_id, MedicalRecord.deleted_at.is_(None))
            .order_by(MedicalRecord.created_at.desc())
        )
    ).scalars().all()

    visible = [
        row
        for row in all_rows
        if not row.is_private
        or row.recorded_by_user_id == user.id
        or str(doctor.id) in row.shared_with_doctor_ids
    ]
    for rec in visible:
        await _log_access(
            db, record_id=rec.id, user=user, action="VIEW", ip_address=ip_address
        )
    if visible:
        await db.commit()
    return [_to_record_out(row, api_v1_prefix=api_v1_prefix) for row in visible]
