"""Business logic for doctor profiles, private file uploads, and verification."""

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import BadRequestError, NotFoundError
from app.core.storage import (
    DOCUMENT_ALLOWED_MIMES,
    PHOTO_ALLOWED_MIMES,
    MalwareScanner,
    StorageBackend,
    generate_storage_key,
    validate_upload_bytes,
)
from app.db.files import StoredFile
from app.db.types import (
    extract_lat_expr,
    extract_lng_expr,
    st_distance_meters,
    st_dwithin_meters,
)
from app.modules.auth.models import User
from app.modules.chambers.geocoding import haversine_km
from app.modules.chambers.models import Chamber
from app.modules.chambers.service import list_public_chambers_by_doctor_ids
from app.modules.doctors.models import (
    Doctor,
    DoctorQualification,
    DoctorVerificationDocument,
)
from app.modules.doctors.schemas import (
    ChamberSearchOut,
    DoctorBookingSettingsUpdate,
    DoctorPrivateProfileOut,
    DoctorProfileUpdate,
    DoctorPublicProfileOut,
    DoctorSearchItemOut,
    DocumentType,
    PaginatedDoctorSearchOut,
    QualificationIn,
    QualificationOut,
    VerificationDocumentOut,
    VerificationStatus,
    VerificationStatusOut,
)
from app.modules.doctors.verification import ManualOffPlatformProvider, VerificationProvider
from app.modules.scheduling.models import AppointmentSlot, ChamberSchedule, DoctorLeave
from app.modules.scheduling.service import compute_chamber_days_for_range


def _utcnow() -> datetime:
    return datetime.now(UTC)


async def _get_doctor_by_user_or_404(db: AsyncSession, user: User) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.user_id == user.id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_NOT_FOUND", message="Doctor profile not found.")
    return doctor


async def _get_doctor_by_id_or_404(db: AsyncSession, doctor_id: uuid.UUID) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.id == doctor_id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_NOT_FOUND", message="Doctor not found.")
    return doctor


def _photo_url(doctor: Doctor, api_v1_prefix: str) -> str | None:
    if doctor.photo_file_id is None:
        return None
    return f"{api_v1_prefix}/doctors/{doctor.id}/photo"


async def _list_qualifications(db: AsyncSession, doctor_id: uuid.UUID) -> list[QualificationOut]:
    rows = (
        await db.execute(
            select(DoctorQualification)
            .where(
                DoctorQualification.doctor_id == doctor_id,
                DoctorQualification.deleted_at.is_(None),
            )
            .order_by(DoctorQualification.created_at.asc())
        )
    ).scalars().all()
    return [QualificationOut.model_validate(r) for r in rows]


async def _list_documents(
    db: AsyncSession, doctor_id: uuid.UUID
) -> list[VerificationDocumentOut]:
    rows = (
        await db.execute(
            select(DoctorVerificationDocument, StoredFile)
            .join(StoredFile, StoredFile.id == DoctorVerificationDocument.file_id)
            .where(
                DoctorVerificationDocument.doctor_id == doctor_id,
                DoctorVerificationDocument.deleted_at.is_(None),
                StoredFile.deleted_at.is_(None),
            )
            .order_by(DoctorVerificationDocument.submitted_at.asc())
        )
    ).all()
    return [
        VerificationDocumentOut(
            id=doc.id,
            file_id=doc.file_id,
            document_type=doc.document_type,
            original_filename=sf.original_filename,
            mime_type=sf.mime_type,
            size_bytes=sf.size_bytes,
            submitted_at=doc.submitted_at,
        )
        for doc, sf in rows
    ]


async def get_doctor_private_profile(
    db: AsyncSession, *, user: User, api_v1_prefix: str
) -> DoctorPrivateProfileOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    qualifications = await _list_qualifications(db, doctor.id)
    docs = await _list_documents(db, doctor.id)
    v_status: VerificationStatus = doctor.verification_status  # type: ignore[assignment]
    return DoctorPrivateProfileOut(
        id=doctor.id,
        user_id=doctor.user_id,
        full_name=doctor.full_name,
        specialization=doctor.specialization,
        registration_number=doctor.registration_number,
        registration_council=doctor.registration_council,
        experience_years=doctor.experience_years,
        bio=doctor.bio,
        photo_file_id=doctor.photo_file_id,
        photo_url=_photo_url(doctor, api_v1_prefix),
        verification_status=v_status,
        is_verified=doctor.verification_status == "VERIFIED",
        verified_at=doctor.verified_at,
        verification_notes=doctor.verification_notes,
        auto_confirm_appointments=doctor.auto_confirm_appointments,
        pending_expiry_minutes=doctor.pending_expiry_minutes,
        qualifications=qualifications,
        verification_documents=docs,
        created_at=doctor.created_at,
        updated_at=doctor.updated_at,
    )


async def update_doctor_profile(
    db: AsyncSession,
    *,
    user: User,
    payload: DoctorProfileUpdate,
    api_v1_prefix: str,
) -> DoctorPrivateProfileOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    doctor.full_name = payload.full_name
    doctor.specialization = payload.specialization
    doctor.registration_number = payload.registration_number
    doctor.registration_council = payload.registration_council
    doctor.experience_years = payload.experience_years
    doctor.bio = payload.bio
    doctor.updated_at = _utcnow()
    await db.commit()
    return await get_doctor_private_profile(db, user=user, api_v1_prefix=api_v1_prefix)


async def update_doctor_booking_settings(
    db: AsyncSession,
    *,
    user: User,
    payload: DoctorBookingSettingsUpdate,
    api_v1_prefix: str,
) -> DoctorPrivateProfileOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    doctor.auto_confirm_appointments = payload.auto_confirm_appointments
    doctor.pending_expiry_minutes = payload.pending_expiry_minutes
    doctor.updated_at = _utcnow()
    await db.commit()
    return await get_doctor_private_profile(db, user=user, api_v1_prefix=api_v1_prefix)


async def upload_doctor_photo(
    db: AsyncSession,
    *,
    user: User,
    data: bytes,
    filename: str | None,
    settings: Settings,
    storage: StorageBackend,
    scanner: MalwareScanner | None,
    api_v1_prefix: str,
) -> DoctorPrivateProfileOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    validated = await validate_upload_bytes(
        data=data,
        filename=filename,
        allowed_mimes=PHOTO_ALLOWED_MIMES,
        max_mb=settings.max_photo_upload_mb,
        scanner=scanner,
    )
    key = generate_storage_key("doctor-photos", validated.extension)
    await storage.put_bytes(key=key, data=validated.data)

    stored = StoredFile(
        uploaded_by_user_id=user.id,
        storage_backend=storage.backend_name,
        storage_key=key,
        original_filename=validated.original_filename,
        mime_type=validated.mime_type,
        size_bytes=validated.size_bytes,
        sha256=validated.sha256,
    )
    db.add(stored)
    await db.flush()
    doctor.photo_file_id = stored.id
    doctor.updated_at = _utcnow()
    await db.commit()
    return await get_doctor_private_profile(db, user=user, api_v1_prefix=api_v1_prefix)


async def list_doctor_qualifications(
    db: AsyncSession, *, user: User
) -> list[QualificationOut]:
    doctor = await _get_doctor_by_user_or_404(db, user)
    return await _list_qualifications(db, doctor.id)


async def add_doctor_qualification(
    db: AsyncSession, *, user: User, payload: QualificationIn
) -> QualificationOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    row = DoctorQualification(
        doctor_id=doctor.id,
        degree=payload.degree.strip(),
        institution=payload.institution.strip(),
        completion_year=payload.completion_year,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return QualificationOut.model_validate(row)


async def update_doctor_qualification(
    db: AsyncSession,
    *,
    user: User,
    qualification_id: uuid.UUID,
    payload: QualificationIn,
) -> QualificationOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    row = (
        await db.execute(
            select(DoctorQualification).where(
                DoctorQualification.id == qualification_id,
                DoctorQualification.doctor_id == doctor.id,
                DoctorQualification.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError(
            code="QUALIFICATION_NOT_FOUND", message="Qualification record not found."
        )
    row.degree = payload.degree.strip()
    row.institution = payload.institution.strip()
    row.completion_year = payload.completion_year
    await db.commit()
    await db.refresh(row)
    return QualificationOut.model_validate(row)


async def delete_doctor_qualification(
    db: AsyncSession, *, user: User, qualification_id: uuid.UUID
) -> None:
    doctor = await _get_doctor_by_user_or_404(db, user)
    row = (
        await db.execute(
            select(DoctorQualification).where(
                DoctorQualification.id == qualification_id,
                DoctorQualification.doctor_id == doctor.id,
                DoctorQualification.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError(
            code="QUALIFICATION_NOT_FOUND", message="Qualification record not found."
        )
    row.deleted_at = _utcnow()
    await db.commit()


async def list_verification_documents(
    db: AsyncSession, *, user: User
) -> list[VerificationDocumentOut]:
    doctor = await _get_doctor_by_user_or_404(db, user)
    return await _list_documents(db, doctor.id)


async def upload_verification_document(
    db: AsyncSession,
    *,
    user: User,
    document_type: DocumentType,
    data: bytes,
    filename: str | None,
    settings: Settings,
    storage: StorageBackend,
    scanner: MalwareScanner | None,
) -> VerificationDocumentOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    validated = await validate_upload_bytes(
        data=data,
        filename=filename,
        allowed_mimes=DOCUMENT_ALLOWED_MIMES,
        max_mb=settings.max_upload_mb,
        scanner=scanner,
    )
    key = generate_storage_key("doctor-verification", validated.extension)
    await storage.put_bytes(key=key, data=validated.data)

    stored = StoredFile(
        uploaded_by_user_id=user.id,
        storage_backend=storage.backend_name,
        storage_key=key,
        original_filename=validated.original_filename,
        mime_type=validated.mime_type,
        size_bytes=validated.size_bytes,
        sha256=validated.sha256,
    )
    db.add(stored)
    await db.flush()

    doc = DoctorVerificationDocument(
        doctor_id=doctor.id,
        file_id=stored.id,
        document_type=document_type,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)
    return VerificationDocumentOut(
        id=doc.id,
        file_id=stored.id,
        document_type=doc.document_type,
        original_filename=stored.original_filename,
        mime_type=stored.mime_type,
        size_bytes=stored.size_bytes,
        submitted_at=doc.submitted_at,
    )


async def read_owned_verification_document(
    db: AsyncSession,
    *,
    user: User,
    document_id: uuid.UUID,
    storage: StorageBackend,
) -> tuple[StoredFile, bytes]:
    doctor = await _get_doctor_by_user_or_404(db, user)
    row = (
        await db.execute(
            select(DoctorVerificationDocument, StoredFile)
            .join(StoredFile, StoredFile.id == DoctorVerificationDocument.file_id)
            .where(
                DoctorVerificationDocument.id == document_id,
                DoctorVerificationDocument.doctor_id == doctor.id,
                DoctorVerificationDocument.deleted_at.is_(None),
                StoredFile.deleted_at.is_(None),
            )
        )
    ).first()
    if row is None:
        raise NotFoundError(code="DOCUMENT_NOT_FOUND", message="Verification document not found.")
    _, stored_file = row
    file_bytes = await storage.get_bytes(key=stored_file.storage_key)
    return stored_file, file_bytes


async def submit_doctor_verification(
    db: AsyncSession,
    *,
    user: User,
    provider: VerificationProvider | None = None,
    ip_address: str | None = None,
) -> VerificationStatusOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    active_provider = provider or ManualOffPlatformProvider()
    updated = await active_provider.submit_for_verification(
        db, doctor=doctor, ip_address=ip_address
    )
    v_status: VerificationStatus = updated.verification_status  # type: ignore[assignment]
    return VerificationStatusOut(
        doctor_id=updated.id,
        verification_status=v_status,
        is_verified=updated.verification_status == "VERIFIED",
        verified_at=updated.verified_at,
        verification_notes=updated.verification_notes,
    )


async def get_doctor_public_profile(
    db: AsyncSession, *, doctor_id: uuid.UUID, api_v1_prefix: str
) -> DoctorPublicProfileOut:
    doctor = await _get_doctor_by_id_or_404(db, doctor_id)
    qualifications = await _list_qualifications(db, doctor.id)
    chambers_map = await list_public_chambers_by_doctor_ids(db, doctor_ids=[doctor.id])
    v_status: VerificationStatus = doctor.verification_status  # type: ignore[assignment]
    return DoctorPublicProfileOut(
        id=doctor.id,
        full_name=doctor.full_name,
        specialization=doctor.specialization,
        registration_council=doctor.registration_council,
        experience_years=doctor.experience_years,
        bio=doctor.bio,
        photo_url=_photo_url(doctor, api_v1_prefix),
        verification_status=v_status,
        is_verified=doctor.verification_status == "VERIFIED",
        qualifications=qualifications,
        chambers=chambers_map.get(doctor.id, []),
    )


def _slot_matches_time_of_day(hour: int, time_of_day: str | None) -> bool:
    if time_of_day == "morning":
        return hour < 12
    if time_of_day == "afternoon":
        return 12 <= hour < 17
    if time_of_day == "evening":
        return hour >= 17
    return True


async def _compute_doctor_slot_summary(
    db: AsyncSession,
    *,
    chambers: list[Chamber],
    now_utc: datetime,
    availability_window: str | None,
    time_of_day: str | None,
) -> tuple[int, datetime | None, datetime | None, bool]:
    today_count = 0
    today_next: datetime | None = None
    next_slot: datetime | None = None
    matched = availability_window is None and time_of_day is None

    for chamber in chambers:
        try:
            tz = ZoneInfo(chamber.timezone)
        except Exception:
            tz = ZoneInfo("UTC")
        today_local = now_utc.astimezone(tz).date()
        end_local = today_local + timedelta(days=6)
        days = await compute_chamber_days_for_range(
            db,
            chamber=chamber,
            from_date=today_local,
            to_date=end_local,
            include_unavailable=False,
            now_utc=now_utc,
        )
        for day in days:
            for slot in day.slots:
                if slot.status != "AVAILABLE":
                    continue
                if next_slot is None or slot.slot_start < next_slot:
                    next_slot = slot.slot_start
                if day.day == today_local:
                    today_count += 1
                    if today_next is None or slot.slot_start < today_next:
                        today_next = slot.slot_start
                window_ok = True
                if availability_window == "today":
                    window_ok = day.day == today_local
                elif availability_window == "tomorrow":
                    window_ok = day.day == today_local + timedelta(days=1)
                elif availability_window == "week":
                    window_ok = today_local <= day.day <= end_local
                local_hour = slot.slot_start.astimezone(tz).hour
                if window_ok and _slot_matches_time_of_day(local_hour, time_of_day):
                    matched = True

    return today_count, today_next, next_slot, matched


async def search_doctors(
    db: AsyncSession,
    *,
    api_v1_prefix: str,
    lat: float | None,
    lng: float | None,
    radius_km: float,
    q: str | None,
    city: str | None = None,
    pincode: str | None = None,
    area: str | None = None,
    specialization: str | None,
    fee_min: Decimal | None,
    fee_max: Decimal | None,
    available_on: date | None,
    consultation_day: int | None = None,
    availability_window: str | None = None,
    time_of_day: str | None = None,
    available_only: bool = False,
    verified_only: bool,
    sort: str,
    page: int,
    limit: int,
) -> PaginatedDoctorSearchOut:
    if (lat is None) != (lng is None):
        raise BadRequestError(
            code="INVALID_COORDINATES",
            message="Both lat and lng query parameters must be provided together.",
        )
    if fee_min is not None and fee_max is not None and fee_min > fee_max:
        raise BadRequestError(
            code="INVALID_FEE_RANGE",
            message="fee_min cannot exceed fee_max.",
        )

    filters: list[object] = [
        Doctor.deleted_at.is_(None),
        Chamber.deleted_at.is_(None),
        Chamber.is_active.is_(True),
    ]
    if verified_only:
        filters.append(Doctor.verification_status == "VERIFIED")
    if specialization is not None and specialization.strip():
        filters.append(Doctor.specialization.ilike(f"%{specialization.strip()}%"))
    if city is not None and city.strip():
        filters.append(Chamber.city.ilike(f"%{city.strip()}%"))
    if pincode is not None and pincode.strip():
        filters.append(Chamber.postal_code.ilike(f"%{pincode.strip()}%"))
    if area is not None and area.strip():
        area_pattern = f"%{area.strip()}%"
        filters.append(
            or_(
                Chamber.locality.ilike(area_pattern),
                Chamber.address_line1.ilike(area_pattern),
                Chamber.address_line2.ilike(area_pattern),
                Chamber.name.ilike(area_pattern),
            )
        )
    if q is not None and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Doctor.full_name.ilike(pattern),
                Doctor.specialization.ilike(pattern),
                Chamber.name.ilike(pattern),
                Chamber.locality.ilike(pattern),
                Chamber.city.ilike(pattern),
                Chamber.state.ilike(pattern),
                Chamber.formatted_address.ilike(pattern),
                Chamber.address_line1.ilike(pattern),
                Chamber.address_line2.ilike(pattern),
                Chamber.postal_code.ilike(pattern),
            )
        )
    if fee_min is not None:
        filters.append(Chamber.consultation_fee >= fee_min)
    if fee_max is not None:
        filters.append(Chamber.consultation_fee <= fee_max)

    target_day = available_on.weekday() if available_on is not None else consultation_day
    if target_day is not None:
        filters.append(
            exists(
                select(ChamberSchedule.id).where(
                    ChamberSchedule.chamber_id == Chamber.id,
                    ChamberSchedule.weekday == target_day,
                    ChamberSchedule.is_active.is_(True),
                    ChamberSchedule.deleted_at.is_(None),
                )
            )
        )
    elif available_only:
        filters.append(
            exists(
                select(ChamberSchedule.id).where(
                    ChamberSchedule.chamber_id == Chamber.id,
                    ChamberSchedule.is_active.is_(True),
                    ChamberSchedule.deleted_at.is_(None),
                )
            )
        )

    if available_on is not None:
        filters.append(
            ~exists(
                select(DoctorLeave.id).where(
                    DoctorLeave.doctor_id == Doctor.id,
                    DoctorLeave.deleted_at.is_(None),
                    DoctorLeave.start_date <= available_on,
                    DoctorLeave.end_date >= available_on,
                    or_(DoctorLeave.chamber_id.is_(None), DoctorLeave.chamber_id == Chamber.id),
                )
            )
        )

    has_coords = lat is not None and lng is not None
    if has_coords:
        assert lat is not None and lng is not None
        filters.append(Chamber.latitude_deg.is_not(None))
        filters.append(Chamber.longitude_deg.is_not(None))
        filters.append(st_dwithin_meters(Chamber.location, lat, lng, radius_km * 1000.0))

    min_fee_expr = func.min(Chamber.consultation_fee).label("min_fee")
    max_fee_expr = func.max(Chamber.consultation_fee).label("max_fee")

    base_group_stmt = (
        select(Doctor.id)
        .join(Chamber, Chamber.doctor_id == Doctor.id)
        .where(*filters)  # type: ignore[arg-type]
        .group_by(Doctor.id)
    )
    total = int(
        (
            await db.execute(select(func.count()).select_from(base_group_stmt.subquery()))
        ).scalar_one()
    )

    if total == 0:
        return PaginatedDoctorSearchOut(items=[], page=page, limit=limit, total=0)

    if has_coords:
        assert lat is not None and lng is not None
        dist_expr = st_distance_meters(Chamber.location, lat, lng)
        min_dist_expr = func.min(dist_expr).label("min_dist_m")
    else:
        min_dist_expr = func.min(Doctor.experience_years).label("min_dist_m")

    now_utc = _utcnow()
    next_slot_subq = (
        select(func.min(func.lower(AppointmentSlot.slot_range)))
        .select_from(AppointmentSlot)
        .join(Chamber, Chamber.id == AppointmentSlot.chamber_id)
        .where(
            Chamber.doctor_id == Doctor.id,
            Chamber.deleted_at.is_(None),
            Chamber.is_active.is_(True),
            AppointmentSlot.status == "OPEN",
            func.lower(AppointmentSlot.slot_range) >= now_utc,
        )
        .correlate(Doctor)
        .scalar_subquery()
    )

    order_clauses: list[Any]
    if sort == "fee":
        order_clauses = [min_fee_expr.asc(), Doctor.experience_years.desc(), Doctor.id.asc()]
    elif sort == "experience":
        order_clauses = [Doctor.experience_years.desc(), min_fee_expr.asc(), Doctor.id.asc()]
    elif sort == "name":
        order_clauses = [Doctor.full_name.asc(), Doctor.id.asc()]
    elif sort == "availability":
        order_clauses = [
            next_slot_subq.asc().nulls_last(),
            Doctor.experience_years.desc(),
            Doctor.id.asc(),
        ]
    elif has_coords:
        order_clauses = [min_dist_expr.asc(), Doctor.experience_years.desc(), Doctor.id.asc()]
    else:
        order_clauses = [Doctor.experience_years.desc(), min_fee_expr.asc(), Doctor.id.asc()]

    offset = (page - 1) * limit
    needs_slot_filtering = (
        availability_window is not None or time_of_day is not None or sort == "availability"
    )
    fetch_offset = 0 if needs_slot_filtering else offset
    fetch_limit = 200 if needs_slot_filtering else limit

    doctor_agg_rows = (
        await db.execute(
            select(
                Doctor,
                min_fee_expr,
                max_fee_expr,
                min_dist_expr,
                next_slot_subq.label("next_slot"),
            )
            .join(Chamber, Chamber.doctor_id == Doctor.id)
            .where(*filters)  # type: ignore[arg-type]
            .group_by(Doctor.id)
            .order_by(*order_clauses)
            .offset(fetch_offset)
            .limit(fetch_limit)
        )
    ).all()

    if not doctor_agg_rows:
        return PaginatedDoctorSearchOut(items=[], page=page, limit=limit, total=total)

    ordered_doctor_ids = [row[0].id for row in doctor_agg_rows]

    if has_coords:
        assert lat is not None and lng is not None
        chamber_dist_col = st_distance_meters(Chamber.location, lat, lng).label("dist_m")
        chamber_order = [chamber_dist_col.asc(), Chamber.created_at.asc()]
    else:
        chamber_dist_col = extract_lat_expr(Chamber.location).label("dist_m")
        chamber_order = [Chamber.consultation_fee.asc(), Chamber.created_at.asc()]

    chamber_rows = (
        await db.execute(
            select(
                Chamber,
                extract_lat_expr(Chamber.location).label("lat"),
                extract_lng_expr(Chamber.location).label("lng"),
                chamber_dist_col,
            )
            .join(Doctor, Chamber.doctor_id == Doctor.id)
            .where(Chamber.doctor_id.in_(ordered_doctor_ids), *filters)  # type: ignore[arg-type]
            .order_by(*chamber_order)
        )
    ).all()

    chamber_models_by_doctor: dict[uuid.UUID, list[Chamber]] = {
        doc_id: [] for doc_id in ordered_doctor_ids
    }
    chambers_by_doctor: dict[uuid.UUID, list[ChamberSearchOut]] = {
        doc_id: [] for doc_id in ordered_doctor_ids
    }
    for c_row in chamber_rows:
        chamber = c_row[0]
        chamber_models_by_doctor[chamber.doctor_id].append(chamber)
        has_chamber_coords = (
            chamber.latitude_deg is not None and chamber.longitude_deg is not None
        )
        c_lat = (
            float(chamber.latitude_deg)
            if has_chamber_coords
            else (float(c_row[1]) if c_row[1] or c_row[2] else None)
        )
        c_lng = (
            float(chamber.longitude_deg)
            if has_chamber_coords
            else (float(c_row[2]) if c_row[1] or c_row[2] else None)
        )
        dist_km = (
            round(haversine_km(lat, lng, c_lat, c_lng), 2)
            if (
                has_coords
                and lat is not None
                and lng is not None
                and c_lat is not None
                and c_lng is not None
            )
            else None
        )
        chambers_by_doctor[chamber.doctor_id].append(
            ChamberSearchOut(
                id=chamber.id,
                name=chamber.name,
                address_line1=chamber.address_line1,
                address_line2=chamber.address_line2,
                city=chamber.city,
                postal_code=chamber.postal_code,
                formatted_address=chamber.formatted_address,
                locality=chamber.locality,
                state=chamber.state,
                country=chamber.country,
                osm_place_id=chamber.osm_place_id,
                lat=c_lat,
                lng=c_lng,
                phone=chamber.phone,
                consultation_fee=chamber.consultation_fee,
                currency=chamber.currency,
                timezone=chamber.timezone,
                slot_duration_minutes=chamber.slot_duration_minutes,
                notes=chamber.notes,
                is_active=chamber.is_active,
                distance_km=dist_km,
            )
        )

    summaries_by_doctor: dict[uuid.UUID, tuple[int, datetime | None, datetime | None]] = {}
    filtered_agg_rows = []
    for row in doctor_agg_rows:
        doctor = row[0]
        today_count, today_next, computed_next, matched = await _compute_doctor_slot_summary(
            db,
            chambers=chamber_models_by_doctor.get(doctor.id, []),
            now_utc=now_utc,
            availability_window=availability_window,
            time_of_day=time_of_day,
        )
        if not matched:
            continue
        next_slot_val = computed_next if computed_next is not None else row[4]
        summaries_by_doctor[doctor.id] = (today_count, today_next, next_slot_val)
        filtered_agg_rows.append(row)

    if needs_slot_filtering:
        if sort == "availability":
            max_dt = datetime.max.replace(tzinfo=UTC)
            filtered_agg_rows.sort(
                key=lambda r: (
                    summaries_by_doctor[r[0].id][2] or max_dt,
                    -r[0].experience_years,
                    str(r[0].id),
                )
            )
        total = len(filtered_agg_rows)
        paged_agg_rows = filtered_agg_rows[offset : offset + limit]
    else:
        paged_agg_rows = filtered_agg_rows

    paged_ids = [row[0].id for row in paged_agg_rows]
    quals_by_doctor: dict[uuid.UUID, list[str]] = {doc_id: [] for doc_id in paged_ids}
    if paged_ids:
        qual_rows = (
            await db.execute(
                select(DoctorQualification)
                .where(
                    DoctorQualification.doctor_id.in_(paged_ids),
                    DoctorQualification.deleted_at.is_(None),
                )
                .order_by(DoctorQualification.created_at.asc())
            )
        ).scalars().all()
        for q_row in qual_rows:
            quals_by_doctor[q_row.doctor_id].append(q_row.degree)

    items: list[DoctorSearchItemOut] = []
    for row in paged_agg_rows:
        doctor = row[0]
        min_fee = row[1]
        max_fee = row[2]
        matched_chambers = chambers_by_doctor.get(doctor.id, [])
        chamber_distances = [c.distance_km for c in matched_chambers if c.distance_km is not None]
        doc_dist_km = (
            min(chamber_distances)
            if chamber_distances
            else (round(float(row[3]) / 1000.0, 2) if has_coords else None)
        )
        today_count, today_next, next_slot = summaries_by_doctor[doctor.id]
        v_status: VerificationStatus = doctor.verification_status
        items.append(
            DoctorSearchItemOut(
                id=doctor.id,
                full_name=doctor.full_name,
                specialization=doctor.specialization,
                experience_years=doctor.experience_years,
                photo_url=_photo_url(doctor, api_v1_prefix),
                verification_status=v_status,
                is_verified=doctor.verification_status == "VERIFIED",
                min_fee=min_fee,
                max_fee=max_fee,
                currency=matched_chambers[0].currency if matched_chambers else "INR",
                distance_km=doc_dist_km,
                qualifications=quals_by_doctor.get(doctor.id, []),
                today_slots_count=today_count,
                today_next_slot=today_next,
                next_available_slot=next_slot,
                chambers=matched_chambers,
            )
        )

    return PaginatedDoctorSearchOut(items=items, page=page, limit=limit, total=total)


async def read_doctor_public_photo(
    db: AsyncSession, *, doctor_id: uuid.UUID, storage: StorageBackend
) -> tuple[StoredFile, bytes]:
    doctor = await _get_doctor_by_id_or_404(db, doctor_id)
    if doctor.photo_file_id is None:
        raise NotFoundError(code="PHOTO_NOT_FOUND", message="Doctor profile photo not found.")
    stored_file = (
        await db.execute(
            select(StoredFile).where(
                StoredFile.id == doctor.photo_file_id,
                StoredFile.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if stored_file is None:
        raise NotFoundError(code="PHOTO_NOT_FOUND", message="Doctor profile photo not found.")
    data = await storage.get_bytes(key=stored_file.storage_key)
    return stored_file, data
