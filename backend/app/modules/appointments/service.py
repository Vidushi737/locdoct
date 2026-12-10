"""Business logic for transactional appointment booking, lifecycle, rescheduling, and dashboard."""

import hashlib
import json
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnprocessableEntityError,
)
from app.core.security import UserRole
from app.db.idempotency import IdempotencyKey
from app.db.system_settings import get_scheduling_policy
from app.modules.appointments.models import (
    Appointment,
    AppointmentRescheduleRequest,
    AppointmentStatusHistory,
)
from app.modules.appointments.schemas import (
    AppointmentCreate,
    AppointmentDetailOut,
    AppointmentNoteIn,
    AppointmentOut,
    AppointmentStatus,
    AppointmentStatusHistoryOut,
    DailyScheduleEntryOut,
    DailyScheduleOut,
    DailyScheduleSummaryOut,
    DoctorDashboardActivityOut,
    DoctorDashboardCountsOut,
    DoctorDashboardOut,
    DoctorRescheduleIn,
    PaginatedAppointmentsOut,
    PatientRescheduleRequestIn,
    RescheduleRequestOut,
    RescheduleRequestStatus,
)
from app.modules.auth.models import User
from app.modules.chambers.models import Chamber
from app.modules.doctors.models import Doctor
from app.modules.notifications.outbox import enqueue_outbox_event
from app.modules.patients.models import Patient
from app.modules.scheduling.models import AppointmentSlot
from app.modules.scheduling.service import compute_chamber_days_for_range

_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "PENDING": {"CONFIRMED", "REJECTED", "CANCELLED"},
    "CONFIRMED": {"COMPLETED", "NO_SHOW", "CANCELLED"},
    "REJECTED": set(),
    "CANCELLED": set(),
    "COMPLETED": set(),
    "NO_SHOW": set(),
}


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _to_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _advisory_lock_key(seed: str) -> int:
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    return int.from_bytes(digest[:8], byteorder="big", signed=True)


def _to_appointment_out(
    appt: Appointment,
    *,
    chamber: Chamber,
    doctor: Doctor,
    patient: Patient,
    include_doctor_notes: bool = False,
) -> AppointmentOut:
    status_val: AppointmentStatus = appt.status  # type: ignore[assignment]
    return AppointmentOut(
        id=appt.id,
        patient_id=appt.patient_id,
        doctor_id=appt.doctor_id,
        chamber_id=appt.chamber_id,
        slot_id=appt.slot_id,
        slot_start=_to_utc(appt.slot_range.lower),
        slot_end=_to_utc(appt.slot_range.upper),
        status=status_val,
        reason=appt.reason,
        cancellation_reason=appt.cancellation_reason,
        doctor_notes=appt.doctor_notes if include_doctor_notes else None,
        expires_at=appt.expires_at,
        chamber_name=chamber.name,
        chamber_city=chamber.city,
        chamber_timezone=chamber.timezone,
        doctor_name=doctor.full_name,
        doctor_specialization=doctor.specialization,
        patient_name=patient.full_name,
        created_at=appt.created_at,
        updated_at=appt.updated_at,
    )


def _to_history_out(entry: AppointmentStatusHistory) -> AppointmentStatusHistoryOut:
    return AppointmentStatusHistoryOut(
        id=entry.id,
        from_status=entry.from_status,
        to_status=entry.to_status,
        from_slot_start=_to_utc(entry.from_slot_range.lower) if entry.from_slot_range else None,
        from_slot_end=_to_utc(entry.from_slot_range.upper) if entry.from_slot_range else None,
        to_slot_start=_to_utc(entry.to_slot_range.lower) if entry.to_slot_range else None,
        to_slot_end=_to_utc(entry.to_slot_range.upper) if entry.to_slot_range else None,
        actor_user_id=entry.actor_user_id,
        reason=entry.reason,
        created_at=entry.created_at,
    )


def _to_reschedule_out(req: AppointmentRescheduleRequest) -> RescheduleRequestOut:
    req_status: RescheduleRequestStatus = req.status  # type: ignore[assignment]
    return RescheduleRequestOut(
        id=req.id,
        appointment_id=req.appointment_id,
        requested_by_user_id=req.requested_by_user_id,
        proposed_slot_start=_to_utc(req.proposed_slot_range.lower),
        proposed_slot_end=_to_utc(req.proposed_slot_range.upper),
        status=req_status,
        reason=req.reason,
        created_at=req.created_at,
        resolved_at=req.resolved_at,
    )


async def _get_patient_for_user(db: AsyncSession, user: User) -> Patient:
    patient = (
        await db.execute(
            select(Patient).where(Patient.user_id == user.id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None:
        raise NotFoundError(code="PATIENT_NOT_FOUND", message="Patient profile not found.")
    return patient


async def _get_doctor_for_user(db: AsyncSession, user: User) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.user_id == user.id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_NOT_FOUND", message="Doctor profile not found.")
    return doctor


async def _hydrate_appointments(
    db: AsyncSession, rows: list[Appointment], *, include_doctor_notes: bool = False
) -> list[AppointmentOut]:
    if not rows:
        return []
    chamber_ids = list({a.chamber_id for a in rows})
    doctor_ids = list({a.doctor_id for a in rows})
    patient_ids = list({a.patient_id for a in rows})

    chambers = {
        c.id: c
        for c in (
            await db.execute(select(Chamber).where(Chamber.id.in_(chamber_ids)))
        ).scalars().all()
    }
    doctors = {
        d.id: d
        for d in (
            await db.execute(select(Doctor).where(Doctor.id.in_(doctor_ids)))
        ).scalars().all()
    }
    patients = {
        p.id: p
        for p in (
            await db.execute(select(Patient).where(Patient.id.in_(patient_ids)))
        ).scalars().all()
    }

    return [
        _to_appointment_out(
            a,
            chamber=chambers[a.chamber_id],
            doctor=doctors[a.doctor_id],
            patient=patients[a.patient_id],
            include_doctor_notes=include_doctor_notes,
        )
        for a in rows
    ]


async def expire_stale_pending_appointments(
    db: AsyncSession,
    *,
    chamber_id: uuid.UUID | None = None,
    doctor_id: uuid.UUID | None = None,
    patient_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> int:
    """Release expired PENDING slot holds back to OPEN and record history."""
    effective_now = now or _utcnow()
    filters: list[Any] = [
        Appointment.status == "PENDING",
        Appointment.expires_at.is_not(None),
        Appointment.expires_at <= effective_now,
    ]
    if chamber_id is not None:
        filters.append(Appointment.chamber_id == chamber_id)
    if doctor_id is not None:
        filters.append(Appointment.doctor_id == doctor_id)
    if patient_id is not None:
        filters.append(Appointment.patient_id == patient_id)

    expired_rows = (
        await db.execute(
            select(Appointment, Doctor.user_id)
            .join(Doctor, Doctor.id == Appointment.doctor_id)
            .where(*filters)
            .with_for_update()
        )
    ).all()

    if not expired_rows:
        return 0

    for appt, doctor_user_id in expired_rows:
        appt.status = "CANCELLED"
        appt.cancellation_reason = "Pending request expired automatically"
        appt.expires_at = None
        appt.updated_at = effective_now
        await _free_slot_if_booked(db, slot_id=appt.slot_id, actor_user_id=doctor_user_id)
        db.add(
            AppointmentStatusHistory(
                appointment_id=appt.id,
                from_status="PENDING",
                to_status="CANCELLED",
                actor_user_id=doctor_user_id,
                reason="Pending request expired automatically",
            )
        )
    await db.flush()
    return len(expired_rows)


async def _reserve_slot_for_booking(
    db: AsyncSession,
    *,
    chamber: Chamber,
    start_utc: datetime,
    end_utc: datetime,
    actor_user_id: uuid.UUID,
) -> AppointmentSlot:
    await expire_stale_pending_appointments(db, chamber_id=chamber.id)
    req_range = Range(start_utc, end_utc, bounds="[)")

    overlapping_slots = (
        await db.execute(
            select(AppointmentSlot)
            .where(
                AppointmentSlot.chamber_id == chamber.id,
                AppointmentSlot.slot_range.op("&&")(req_range),
            )
            .with_for_update()
        )
    ).scalars().all()

    for existing_slot in overlapping_slots:
        if existing_slot.status == "BOOKED":
            raise ConflictError(
                code="SLOT_TAKEN",
                message="This time slot is already booked.",
            )

    overlapping_appts = (
        await db.execute(
            select(Appointment.id)
            .where(
                Appointment.chamber_id == chamber.id,
                Appointment.status.in_(("PENDING", "CONFIRMED")),
                Appointment.slot_range.op("&&")(req_range),
            )
            .with_for_update()
        )
    ).scalars().all()
    if overlapping_appts:
        raise ConflictError(
            code="SLOT_TAKEN",
            message="This time slot is already booked.",
        )

    local_day = start_utc.astimezone(ZoneInfo(chamber.timezone)).date()
    days = await compute_chamber_days_for_range(
        db,
        chamber=chamber,
        from_date=local_day,
        to_date=local_day,
        include_unavailable=False,
    )
    matched = next(
        (
            slot
            for day in days
            for slot in day.slots
            if (
                slot.slot_start == start_utc
                and slot.slot_end == end_utc
                and slot.status == "AVAILABLE"
            )
        ),
        None,
    )
    if matched is None:
        raise ConflictError(
            code="SLOT_UNAVAILABLE",
            message="Selected slot is not available for booking.",
        )

    exact_slot = next(
        (
            row
            for row in overlapping_slots
            if _to_utc(row.slot_range.lower) == start_utc
            and _to_utc(row.slot_range.upper) == end_utc
        ),
        None,
    )
    if exact_slot is not None:
        exact_slot.status = "BOOKED"
        exact_slot.updated_by_user_id = actor_user_id
        exact_slot.updated_at = _utcnow()
        return exact_slot

    if overlapping_slots:
        raise ConflictError(
            code="SLOT_UNAVAILABLE",
            message="Selected slot overlaps an existing slot restriction.",
        )

    created_slot = AppointmentSlot(
        chamber_id=chamber.id,
        slot_range=req_range,
        status="BOOKED",
        updated_by_user_id=actor_user_id,
    )
    db.add(created_slot)
    await db.flush()
    return created_slot


async def _free_slot_if_booked(
    db: AsyncSession, *, slot_id: uuid.UUID | None, actor_user_id: uuid.UUID
) -> None:
    if slot_id is None:
        return
    slot = (
        await db.execute(
            select(AppointmentSlot).where(AppointmentSlot.id == slot_id).with_for_update()
        )
    ).scalar_one_or_none()
    if slot is not None and slot.status == "BOOKED":
        slot.status = "OPEN"
        slot.updated_by_user_id = actor_user_id
        slot.updated_at = _utcnow()


async def create_appointment(
    db: AsyncSession,
    *,
    user: User,
    payload: AppointmentCreate,
    idempotency_key: str | None,
) -> AppointmentOut:
    patient = await _get_patient_for_user(db, user)
    start_utc = _to_utc(payload.slot_start)
    end_utc = _to_utc(payload.slot_end)
    cleaned_reason = payload.reason.strip() if payload.reason else None

    endpoint_tag = "POST:/api/v1/appointments"
    canonical_payload = json.dumps(
        {
            "chamber_id": str(payload.chamber_id),
            "slot_start": start_utc.isoformat(),
            "slot_end": end_utc.isoformat(),
            "reason": cleaned_reason or "",
        },
        sort_keys=True,
    )
    req_hash = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()

    if idempotency_key:
        lock_id = _advisory_lock_key(f"{user.id}:{endpoint_tag}:{idempotency_key}")
        await db.execute(select(func.pg_advisory_xact_lock(lock_id)))
        existing_idem = (
            await db.execute(
                select(IdempotencyKey).where(
                    IdempotencyKey.user_id == user.id,
                    IdempotencyKey.endpoint == endpoint_tag,
                    IdempotencyKey.key == idempotency_key,
                    IdempotencyKey.expires_at > _utcnow(),
                )
            )
        ).scalar_one_or_none()
        if existing_idem is not None:
            if existing_idem.request_hash != req_hash:
                raise ConflictError(
                    code="IDEMPOTENCY_CONFLICT",
                    message="Idempotency-Key was already used with different request parameters.",
                )
            return AppointmentOut.model_validate(existing_idem.response_body)

    row = (
        await db.execute(
            select(Chamber, Doctor)
            .join(Doctor, Doctor.id == Chamber.doctor_id)
            .where(
                Chamber.id == payload.chamber_id,
                Chamber.deleted_at.is_(None),
                Chamber.is_active.is_(True),
                Doctor.deleted_at.is_(None),
            )
        )
    ).first()
    if row is None:
        raise NotFoundError(code="CHAMBER_NOT_FOUND", message="Active chamber not found.")
    chamber: Chamber = row[0]
    doctor: Doctor = row[1]

    try:
        slot = await _reserve_slot_for_booking(
            db,
            chamber=chamber,
            start_utc=start_utc,
            end_utc=end_utc,
            actor_user_id=user.id,
        )
        req_range = Range(start_utc, end_utc, bounds="[)")
        now = _utcnow()
        initial_status: AppointmentStatus = (
            "CONFIRMED" if doctor.auto_confirm_appointments else "PENDING"
        )
        expires_at = (
            None
            if initial_status == "CONFIRMED"
            else now + timedelta(minutes=max(5, doctor.pending_expiry_minutes))
        )
        appt = Appointment(
            patient_id=patient.id,
            doctor_id=doctor.id,
            chamber_id=chamber.id,
            slot_id=slot.id,
            slot_range=req_range,
            status=initial_status,
            reason=cleaned_reason,
            expires_at=expires_at,
            idempotency_key=idempotency_key,
        )
        db.add(appt)
        await db.flush()

        db.add(
            AppointmentStatusHistory(
                appointment_id=appt.id,
                from_status=None,
                to_status=initial_status,
                to_slot_range=req_range,
                actor_user_id=user.id,
                reason=cleaned_reason,
            )
        )
        enqueue_outbox_event(
            db,
            event_type=(
                "AppointmentConfirmed"
                if initial_status == "CONFIRMED"
                else "AppointmentRequested"
            ),
            idempotency_key=f"appt:{appt.id}:requested",
            payload={
                "appointment_id": str(appt.id),
                "patient_id": str(patient.id),
                "doctor_id": str(doctor.id),
                "doctor_user_id": str(doctor.user_id),
                "chamber_id": str(chamber.id),
                "slot_start": start_utc.isoformat(),
                "slot_end": end_utc.isoformat(),
            },
        )

        result_dto = _to_appointment_out(appt, chamber=chamber, doctor=doctor, patient=patient)
        if idempotency_key:
            db.add(
                IdempotencyKey(
                    user_id=user.id,
                    endpoint=endpoint_tag,
                    key=idempotency_key,
                    request_hash=req_hash,
                    response_status=201,
                    response_body=result_dto.model_dump(mode="json"),
                    expires_at=_utcnow() + timedelta(hours=24),
                )
            )

        await db.commit()
        return result_dto
    except IntegrityError as exc:
        await db.rollback()
        raise ConflictError(
            code="SLOT_TAKEN",
            message="This time slot is already booked.",
        ) from exc


async def list_patient_appointments(
    db: AsyncSession,
    *,
    user: User,
    status_filter: str | None,
    page: int,
    limit: int,
) -> PaginatedAppointmentsOut:
    patient = await _get_patient_for_user(db, user)
    if await expire_stale_pending_appointments(db, patient_id=patient.id):
        await db.commit()
    filters: list[Any] = [Appointment.patient_id == patient.id]
    if status_filter:
        filters.append(Appointment.status == status_filter.upper())

    total = int(
        (await db.execute(select(func.count(Appointment.id)).where(*filters))).scalar_one()
    )
    rows = (
        await db.execute(
            select(Appointment)
            .where(*filters)
            .order_by(Appointment.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
    ).scalars().all()
    items = await _hydrate_appointments(db, list(rows))
    return PaginatedAppointmentsOut(items=items, page=page, limit=limit, total=total)


async def list_doctor_appointments(
    db: AsyncSession,
    *,
    user: User,
    status_filter: str | None,
    date_filter: date | None,
    chamber_id: uuid.UUID | None,
    page: int,
    limit: int,
) -> PaginatedAppointmentsOut:
    doctor = await _get_doctor_for_user(db, user)
    if await expire_stale_pending_appointments(db, doctor_id=doctor.id):
        await db.commit()
    filters: list[Any] = [Appointment.doctor_id == doctor.id]
    if status_filter:
        filters.append(Appointment.status == status_filter.upper())
    if chamber_id is not None:
        filters.append(Appointment.chamber_id == chamber_id)
    if date_filter is not None:
        day_start = datetime.combine(date_filter, time.min, tzinfo=UTC) - timedelta(days=1)
        day_end = datetime.combine(date_filter, time.max, tzinfo=UTC) + timedelta(days=1)
        filters.append(Appointment.slot_range.op("&&")(Range(day_start, day_end, bounds="[)")))

    all_matching = (
        await db.execute(
            select(Appointment, Chamber)
            .join(Chamber, Chamber.id == Appointment.chamber_id)
            .where(*filters)
            .order_by(Appointment.slot_range.asc())
        )
    ).all()

    if date_filter is not None:
        filtered_appts = [
            row[0]
            for row in all_matching
            if _to_utc(row[0].slot_range.lower).astimezone(ZoneInfo(row[1].timezone)).date()
            == date_filter
        ]
    else:
        filtered_appts = [row[0] for row in all_matching]

    total = len(filtered_appts)
    sliced = filtered_appts[(page - 1) * limit : page * limit]
    items = await _hydrate_appointments(db, sliced, include_doctor_notes=True)
    return PaginatedAppointmentsOut(items=items, page=page, limit=limit, total=total)


async def _get_appointment_with_access_check(
    db: AsyncSession,
    *,
    appointment_id: uuid.UUID,
    user: User,
    require_doctor: bool = False,
) -> tuple[Appointment, Chamber, Doctor, Patient]:
    appt = (
        await db.execute(
            select(Appointment)
            .options(
                selectinload(Appointment.history),
                selectinload(Appointment.reschedule_requests),
            )
            .where(Appointment.id == appointment_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if appt is None:
        raise NotFoundError(code="APPOINTMENT_NOT_FOUND", message="Appointment not found.")

    chamber = (
        await db.execute(select(Chamber).where(Chamber.id == appt.chamber_id))
    ).scalar_one()
    doctor = (
        await db.execute(select(Doctor).where(Doctor.id == appt.doctor_id))
    ).scalar_one()
    patient = (
        await db.execute(select(Patient).where(Patient.id == appt.patient_id))
    ).scalar_one()

    is_doctor_owner = doctor.user_id == user.id
    is_patient_owner = patient.user_id == user.id

    if require_doctor and not is_doctor_owner:
        raise ForbiddenError(
            code="NOT_OWNER",
            message="Only the treating doctor can perform this action.",
        )
    if not (is_doctor_owner or is_patient_owner):
        raise ForbiddenError(
            code="NOT_PARTY",
            message="You do not have permission to access this appointment.",
        )
    return appt, chamber, doctor, patient


async def get_appointment_detail(
    db: AsyncSession, *, user: User, appointment_id: uuid.UUID
) -> AppointmentDetailOut:
    appt, chamber, doctor, patient = await _get_appointment_with_access_check(
        db, appointment_id=appointment_id, user=user
    )
    is_treating_doctor = doctor.user_id == user.id
    base = _to_appointment_out(
        appt,
        chamber=chamber,
        doctor=doctor,
        patient=patient,
        include_doctor_notes=is_treating_doctor,
    )
    return AppointmentDetailOut(
        **base.model_dump(),
        history=[_to_history_out(h) for h in appt.history],
        reschedule_requests=[_to_reschedule_out(r) for r in appt.reschedule_requests],
    )


async def transition_appointment_status(
    db: AsyncSession,
    *,
    user: User,
    appointment_id: uuid.UUID,
    target_status: AppointmentStatus,
    reason: str | None = None,
    require_doctor: bool = True,
) -> AppointmentOut:
    appt, chamber, doctor, patient = await _get_appointment_with_access_check(
        db, appointment_id=appointment_id, user=user, require_doctor=require_doctor
    )

    if target_status not in _ALLOWED_TRANSITIONS.get(appt.status, set()):
        raise ConflictError(
            code="INVALID_TRANSITION",
            message=f"Cannot transition appointment from {appt.status} to {target_status}.",
        )

    cleaned_reason = reason.strip() if reason else None
    now = _utcnow()

    if (
        appt.status == "PENDING"
        and appt.expires_at is not None
        and appt.expires_at <= now
        and target_status == "CONFIRMED"
    ):
        appt.status = "CANCELLED"
        appt.cancellation_reason = "Pending request expired automatically"
        appt.expires_at = None
        appt.updated_at = now
        await _free_slot_if_booked(db, slot_id=appt.slot_id, actor_user_id=doctor.user_id)
        db.add(
            AppointmentStatusHistory(
                appointment_id=appt.id,
                from_status="PENDING",
                to_status="CANCELLED",
                actor_user_id=doctor.user_id,
                reason="Pending request expired automatically",
            )
        )
        await db.commit()
        raise ConflictError(
            code="REQUEST_EXPIRED",
            message="This pending appointment request expired automatically before confirmation.",
        )

    if target_status == "CANCELLED" and user.role == UserRole.PATIENT.value:
        policy = await get_scheduling_policy(db)
        min_delta = timedelta(hours=policy.cancellation_min_hours)
        if _to_utc(appt.slot_range.lower) - now < min_delta:
            raise UnprocessableEntityError(
                code="CANCELLATION_WINDOW_PASSED",
                message=(
                    f"Appointments cannot be cancelled within {policy.cancellation_min_hours} "
                    "hours of start time."
                ),
            )

    prev_status = appt.status
    appt.status = target_status
    appt.expires_at = None
    appt.updated_at = now
    if target_status == "CANCELLED" and cleaned_reason is not None:
        appt.cancellation_reason = cleaned_reason

    if target_status in ("REJECTED", "CANCELLED"):
        await _free_slot_if_booked(db, slot_id=appt.slot_id, actor_user_id=user.id)

    db.add(
        AppointmentStatusHistory(
            appointment_id=appt.id,
            from_status=prev_status,
            to_status=target_status,
            actor_user_id=user.id,
            reason=cleaned_reason,
        )
    )

    event_map = {
        "CONFIRMED": "AppointmentConfirmed",
        "REJECTED": "AppointmentRejected",
        "CANCELLED": "AppointmentCancelled",
        "COMPLETED": "AppointmentCompleted",
        "NO_SHOW": "AppointmentNoShow",
    }
    enqueue_outbox_event(
        db,
        event_type=event_map[target_status],
        idempotency_key=f"appt:{appt.id}:transition:{target_status}:{now.isoformat()}",
        payload={
            "appointment_id": str(appt.id),
            "patient_user_id": str(patient.user_id),
            "doctor_user_id": str(doctor.user_id),
            "from_status": prev_status,
            "to_status": target_status,
            "reason": cleaned_reason,
        },
    )

    await db.commit()
    await db.refresh(appt)
    return _to_appointment_out(
        appt,
        chamber=chamber,
        doctor=doctor,
        patient=patient,
        include_doctor_notes=(doctor.user_id == user.id),
    )


async def update_appointment_notes(
    db: AsyncSession,
    *,
    user: User,
    appointment_id: uuid.UUID,
    payload: AppointmentNoteIn,
) -> AppointmentOut:
    """Save or update private doctor consultation notes (strictly invisible to patients)."""
    appt, chamber, doctor, patient = await _get_appointment_with_access_check(
        db, appointment_id=appointment_id, user=user, require_doctor=True
    )
    appt.doctor_notes = payload.doctor_notes.strip() if payload.doctor_notes else None
    appt.updated_at = _utcnow()
    await db.commit()
    await db.refresh(appt)
    return _to_appointment_out(
        appt, chamber=chamber, doctor=doctor, patient=patient, include_doctor_notes=True
    )


async def request_patient_reschedule(
    db: AsyncSession,
    *,
    user: User,
    appointment_id: uuid.UUID,
    payload: PatientRescheduleRequestIn,
) -> RescheduleRequestOut:
    appt, chamber, doctor, patient = await _get_appointment_with_access_check(
        db, appointment_id=appointment_id, user=user
    )
    if patient.user_id != user.id:
        raise ForbiddenError(
            code="NOT_OWNER",
            message="Only the patient who owns this appointment can request rescheduling.",
        )
    if appt.status not in ("PENDING", "CONFIRMED"):
        raise ConflictError(
            code="INVALID_TRANSITION",
            message=f"Cannot request reschedule for a {appt.status} appointment.",
        )

    start_utc = _to_utc(payload.proposed_slot_start)
    end_utc = _to_utc(payload.proposed_slot_end)
    local_day = start_utc.astimezone(ZoneInfo(chamber.timezone)).date()
    days = await compute_chamber_days_for_range(
        db,
        chamber=chamber,
        from_date=local_day,
        to_date=local_day,
        include_unavailable=False,
    )
    available = any(
        slot.slot_start == start_utc and slot.slot_end == end_utc and slot.status == "AVAILABLE"
        for day in days
        for slot in day.slots
    )
    if not available:
        raise ConflictError(
            code="SLOT_UNAVAILABLE",
            message="Proposed reschedule slot is not available.",
        )

    cleaned_reason = payload.reason.strip() if payload.reason else None
    req = AppointmentRescheduleRequest(
        appointment_id=appt.id,
        requested_by_user_id=user.id,
        proposed_slot_range=Range(start_utc, end_utc, bounds="[)"),
        status="PENDING",
        reason=cleaned_reason,
    )
    db.add(req)
    await db.flush()

    enqueue_outbox_event(
        db,
        event_type="AppointmentRescheduleRequested",
        idempotency_key=f"appt:{appt.id}:resched-req:{req.id}",
        payload={
            "appointment_id": str(appt.id),
            "reschedule_request_id": str(req.id),
            "doctor_user_id": str(doctor.user_id),
            "proposed_slot_start": start_utc.isoformat(),
            "proposed_slot_end": end_utc.isoformat(),
        },
    )

    await db.commit()
    await db.refresh(req)
    return _to_reschedule_out(req)


async def reschedule_appointment_by_doctor(
    db: AsyncSession,
    *,
    user: User,
    appointment_id: uuid.UUID,
    payload: DoctorRescheduleIn,
) -> AppointmentOut:
    appt, chamber, doctor, patient = await _get_appointment_with_access_check(
        db, appointment_id=appointment_id, user=user, require_doctor=True
    )
    if appt.status not in ("PENDING", "CONFIRMED"):
        raise ConflictError(
            code="INVALID_TRANSITION",
            message=f"Cannot reschedule a {appt.status} appointment.",
        )

    new_start = _to_utc(payload.new_slot_start)
    new_end = _to_utc(payload.new_slot_end)
    if (
        new_start == _to_utc(appt.slot_range.lower)
        and new_end == _to_utc(appt.slot_range.upper)
    ):
        raise BadRequestError(
            code="SAME_SLOT",
            message="New reschedule time must differ from the current slot.",
        )

    old_range = appt.slot_range
    new_range = Range(new_start, new_end, bounds="[)")
    cleaned_reason = payload.reason.strip() if payload.reason else None
    now = _utcnow()

    try:
        await _free_slot_if_booked(db, slot_id=appt.slot_id, actor_user_id=user.id)
        new_slot = await _reserve_slot_for_booking(
            db,
            chamber=chamber,
            start_utc=new_start,
            end_utc=new_end,
            actor_user_id=user.id,
        )

        appt.slot_id = new_slot.id
        appt.slot_range = new_range
        appt.updated_at = now

        for req in appt.reschedule_requests:
            if req.status == "PENDING":
                req.status = "APPROVED"
                req.resolved_at = now

        db.add(
            AppointmentStatusHistory(
                appointment_id=appt.id,
                from_status=appt.status,
                to_status=appt.status,
                from_slot_range=old_range,
                to_slot_range=new_range,
                actor_user_id=user.id,
                reason=cleaned_reason,
            )
        )
        enqueue_outbox_event(
            db,
            event_type="AppointmentRescheduled",
            idempotency_key=f"appt:{appt.id}:rescheduled:{now.isoformat()}",
            payload={
                "appointment_id": str(appt.id),
                "patient_user_id": str(patient.user_id),
                "doctor_user_id": str(doctor.user_id),
                "new_slot_start": new_start.isoformat(),
                "new_slot_end": new_end.isoformat(),
                "reason": cleaned_reason,
            },
        )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise ConflictError(
            code="SLOT_TAKEN",
            message="Target reschedule slot is already booked.",
        ) from exc

    await db.refresh(appt)
    return _to_appointment_out(appt, chamber=chamber, doctor=doctor, patient=patient)


async def get_doctor_dashboard(db: AsyncSession, *, user: User) -> DoctorDashboardOut:
    doctor = await _get_doctor_for_user(db, user)
    if await expire_stale_pending_appointments(db, doctor_id=doctor.id):
        await db.commit()
    now = _utcnow()

    rows = (
        await db.execute(
            select(Appointment, Chamber, Patient)
            .join(Chamber, Chamber.id == Appointment.chamber_id)
            .join(Patient, Patient.id == Appointment.patient_id)
            .where(Appointment.doctor_id == doctor.id)
            .order_by(Appointment.slot_range.asc())
        )
    ).all()

    today_items: list[AppointmentOut] = []
    pending_items: list[AppointmentOut] = []
    upcoming_items: list[AppointmentOut] = []
    completed_count = 0
    unique_patients: set[uuid.UUID] = set()

    for appt, chamber, patient in rows:
        unique_patients.add(patient.id)
        if appt.status == "COMPLETED":
            completed_count += 1

        dto = _to_appointment_out(
            appt, chamber=chamber, doctor=doctor, patient=patient, include_doctor_notes=True
        )
        local_today = now.astimezone(ZoneInfo(chamber.timezone)).date()
        appt_local_date = dto.slot_start.astimezone(ZoneInfo(chamber.timezone)).date()

        if appt.status == "PENDING":
            pending_items.append(dto)
        if appt.status in ("PENDING", "CONFIRMED"):
            if appt_local_date == local_today:
                today_items.append(dto)
            if dto.slot_start >= now:
                upcoming_items.append(dto)

    history_rows = (
        await db.execute(
            select(AppointmentStatusHistory, Appointment, Chamber, Patient)
            .join(Appointment, Appointment.id == AppointmentStatusHistory.appointment_id)
            .join(Chamber, Chamber.id == Appointment.chamber_id)
            .join(Patient, Patient.id == Appointment.patient_id)
            .where(Appointment.doctor_id == doctor.id)
            .order_by(AppointmentStatusHistory.created_at.desc())
            .limit(15)
        )
    ).all()

    activity = [
        DoctorDashboardActivityOut(
            id=hist.id,
            appointment_id=appt.id,
            from_status=hist.from_status,
            to_status=hist.to_status,
            patient_name=patient.full_name,
            chamber_name=chamber.name,
            reason=hist.reason,
            created_at=hist.created_at,
        )
        for hist, appt, chamber, patient in history_rows
    ]

    return DoctorDashboardOut(
        today=today_items,
        pending=pending_items,
        upcoming=upcoming_items[:20],
        counts=DoctorDashboardCountsOut(
            today_count=len(today_items),
            pending_count=len(pending_items),
            upcoming_count=len(upcoming_items),
            total_completed=completed_count,
            total_patients=len(unique_patients),
        ),
        recent_activity=activity,
    )


async def get_doctor_daily_schedule(
    db: AsyncSession,
    *,
    user: User,
    target_date: date | None = None,
    chamber_id: uuid.UUID | None = None,
) -> DailyScheduleOut:
    """Merge configured chamber slots and real appointments into a doctor's daily schedule."""
    doctor = await _get_doctor_for_user(db, user)
    if await expire_stale_pending_appointments(db, doctor_id=doctor.id):
        await db.commit()

    chamber_filters: list[Any] = [
        Chamber.doctor_id == doctor.id,
        Chamber.deleted_at.is_(None),
        Chamber.is_active.is_(True),
    ]
    if chamber_id is not None:
        chamber_filters.append(Chamber.id == chamber_id)

    chambers = list(
        (
            await db.execute(
                select(Chamber).where(*chamber_filters).order_by(Chamber.created_at.asc())
            )
        ).scalars().all()
    )
    if chamber_id is not None and not chambers:
        raise NotFoundError(code="CHAMBER_NOT_FOUND", message="Active chamber not found.")

    now = _utcnow()
    default_tz = ZoneInfo(chambers[0].timezone) if chambers else UTC
    resolved_date = target_date or now.astimezone(default_tz).date()

    chamber_ids = [ch.id for ch in chambers]
    appt_rows: list[tuple[Appointment, Chamber, Patient]] = []
    if chamber_ids:
        day_start = datetime.combine(resolved_date, time.min, tzinfo=UTC) - timedelta(days=1)
        day_end = datetime.combine(resolved_date, time.max, tzinfo=UTC) + timedelta(days=1)
        raw_appts = (
            await db.execute(
                select(Appointment, Chamber, Patient)
                .join(Chamber, Chamber.id == Appointment.chamber_id)
                .join(Patient, Patient.id == Appointment.patient_id)
                .where(
                    Appointment.doctor_id == doctor.id,
                    Appointment.chamber_id.in_(chamber_ids),
                    Appointment.slot_range.op("&&")(Range(day_start, day_end, bounds="[)")),
                )
                .order_by(Appointment.slot_range.asc())
            )
        ).all()
        for appt, ch, pt in raw_appts:
            ch_tz = ZoneInfo(ch.timezone)
            if _to_utc(appt.slot_range.lower).astimezone(ch_tz).date() == resolved_date:
                appt_rows.append((appt, ch, pt))

    confirmed_count = 0
    pending_count = 0
    completed_count = 0
    cancelled_count = 0
    active_appts_by_slot: dict[
        tuple[uuid.UUID, datetime, datetime], tuple[Appointment, Chamber, Patient]
    ] = {}
    historical_appts: list[tuple[Appointment, Chamber, Patient]] = []

    for appt, ch, pt in appt_rows:
        if appt.status == "CONFIRMED":
            confirmed_count += 1
        elif appt.status == "PENDING":
            pending_count += 1
        elif appt.status == "COMPLETED":
            completed_count += 1
        elif appt.status in ("CANCELLED", "REJECTED"):
            cancelled_count += 1

        s_utc = _to_utc(appt.slot_range.lower)
        e_utc = _to_utc(appt.slot_range.upper)
        if appt.status in ("CANCELLED", "REJECTED"):
            historical_appts.append((appt, ch, pt))
        else:
            active_appts_by_slot[(ch.id, s_utc, e_utc)] = (appt, ch, pt)

    entries: list[DailyScheduleEntryOut] = []
    available_slots_count = 0
    seen_appt_ids: set[uuid.UUID] = set()

    for ch in chambers:
        ch_tz = ZoneInfo(ch.timezone)
        day_anchor_now = datetime.combine(resolved_date, time.min, tzinfo=ch_tz).astimezone(UTC)
        # Ensure we see the full day's slots cleanly on today/future dates
        today_in_tz = now.astimezone(ch_tz).date()
        effective_now = day_anchor_now if resolved_date >= today_in_tz else now
        generated = await compute_chamber_days_for_range(
            db,
            chamber=ch,
            from_date=resolved_date,
            to_date=resolved_date,
            include_unavailable=True,
            now_utc=effective_now,
        )
        for day in generated:
            for slot in day.slots:
                match = active_appts_by_slot.get((ch.id, slot.slot_start, slot.slot_end))
                if match is not None:
                    appt, _, pt = match
                    seen_appt_ids.add(appt.id)
                    dto = _to_appointment_out(
                        appt, chamber=ch, doctor=doctor, patient=pt, include_doctor_notes=True
                    )
                    entries.append(
                        DailyScheduleEntryOut(
                            slot_start=slot.slot_start,
                            slot_end=slot.slot_end,
                            local_start=slot.local_start,
                            local_end=slot.local_end,
                            chamber_id=ch.id,
                            chamber_name=ch.name,
                            entry_status=dto.status,
                            appointment=dto,
                        )
                    )
                else:
                    if slot.status == "AVAILABLE":
                        available_slots_count += 1
                    fallback_status: Literal["AVAILABLE", "CLOSED"] = (
                        "AVAILABLE" if slot.status == "AVAILABLE" else "CLOSED"
                    )
                    entries.append(
                        DailyScheduleEntryOut(
                            slot_start=slot.slot_start,
                            slot_end=slot.slot_end,
                            local_start=slot.local_start,
                            local_end=slot.local_end,
                            chamber_id=ch.id,
                            chamber_name=ch.name,
                            entry_status=fallback_status,
                            appointment=None,
                        )
                    )

    # Append active appointments on custom/changed hours plus cancelled/rejected history
    for appt, ch, pt in list(active_appts_by_slot.values()) + historical_appts:
        if appt.id in seen_appt_ids:
            continue
        dto = _to_appointment_out(
            appt, chamber=ch, doctor=doctor, patient=pt, include_doctor_notes=True
        )
        ch_tz = ZoneInfo(ch.timezone)
        entries.append(
            DailyScheduleEntryOut(
                slot_start=dto.slot_start,
                slot_end=dto.slot_end,
                local_start=dto.slot_start.astimezone(ch_tz).strftime("%H:%M"),
                local_end=dto.slot_end.astimezone(ch_tz).strftime("%H:%M"),
                chamber_id=ch.id,
                chamber_name=ch.name,
                entry_status=dto.status,
                appointment=dto,
            )
        )

    entries.sort(key=lambda e: (e.slot_start, e.chamber_name))
    return DailyScheduleOut(
        date=resolved_date,
        doctor_name=doctor.full_name,
        chamber_id=chamber_id,
        summary=DailyScheduleSummaryOut(
            date=resolved_date,
            total_appointments=len(appt_rows),
            confirmed_count=confirmed_count,
            pending_count=pending_count,
            completed_count=completed_count,
            cancelled_count=cancelled_count,
            available_slots_count=available_slots_count,
        ),
        entries=entries,
    )
