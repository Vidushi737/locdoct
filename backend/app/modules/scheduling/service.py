"""Business logic for chamber schedules, breaks, leaves, slot overrides, and availability."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.db.system_settings import get_scheduling_policy
from app.modules.appointments.models import Appointment
from app.modules.auth.models import User
from app.modules.chambers.models import Chamber
from app.modules.doctors.models import Doctor
from app.modules.scheduling.engine import (
    BreakWindowInput,
    DateOverrideInput,
    GeneratedDay,
    LeaveWindowInput,
    MaterializedSlotInput,
    ScheduleRuleInput,
    generate_chamber_availability,
)
from app.modules.scheduling.models import (
    AppointmentSlot,
    ChamberBreak,
    ChamberSchedule,
    DateAvailabilityOverride,
    DoctorLeave,
)
from app.modules.scheduling.schemas import (
    AvailabilityDayOut,
    AvailabilitySlotOut,
    BatchScheduleCreate,
    BreakCreate,
    BreakOut,
    ChamberAvailabilityOut,
    DateOverrideCreate,
    DateOverrideOut,
    LeaveCreate,
    LeaveOut,
    ScheduleCreate,
    ScheduleOut,
    ScheduleUpdate,
    SlotOut,
)


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _to_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _to_break_out(brk: ChamberBreak) -> BreakOut:
    return BreakOut(
        id=brk.id,
        schedule_id=brk.schedule_id,
        start_time=brk.start_time,
        end_time=brk.end_time,
        label=brk.label,
    )


def _to_schedule_out(schedule: ChamberSchedule) -> ScheduleOut:
    breaks = sorted(schedule.breaks, key=lambda b: b.start_time)
    return ScheduleOut(
        id=schedule.id,
        chamber_id=schedule.chamber_id,
        weekday=schedule.weekday,
        open_time=schedule.open_time,
        close_time=schedule.close_time,
        slot_duration_override_minutes=schedule.slot_duration_override_minutes,
        is_active=schedule.is_active,
        created_at=schedule.created_at,
        breaks=[_to_break_out(b) for b in breaks],
    )


def _to_leave_out(leave: DoctorLeave) -> LeaveOut:
    return LeaveOut(
        id=leave.id,
        doctor_id=leave.doctor_id,
        chamber_id=leave.chamber_id,
        start_date=leave.start_date,
        end_date=leave.end_date,
        reason=leave.reason,
        created_at=leave.created_at,
    )


def _to_override_out(row: DateAvailabilityOverride) -> DateOverrideOut:
    raw_breaks = row.breaks_json or []
    parsed_breaks = [
        BreakCreate(
            start_time=time.fromisoformat(str(item["start_time"])),
            end_time=time.fromisoformat(str(item["end_time"])),
            label=str(item["label"]) if item.get("label") else None,
        )
        for item in raw_breaks
        if isinstance(item, dict) and "start_time" in item and "end_time" in item
    ]
    return DateOverrideOut(
        id=row.id,
        chamber_id=row.chamber_id,
        override_date=row.override_date,
        is_available=row.is_available,
        open_time=row.open_time,
        close_time=row.close_time,
        slot_duration_override_minutes=row.slot_duration_override_minutes,
        breaks=parsed_breaks,
        reason=row.reason,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _to_slot_out(slot: AppointmentSlot) -> SlotOut:
    status_val: Literal["OPEN", "CLOSED", "BOOKED"] = slot.status  # type: ignore[assignment]
    return SlotOut(
        id=slot.id,
        chamber_id=slot.chamber_id,
        slot_start=slot.slot_range.lower,
        slot_end=slot.slot_range.upper,
        status=status_val,
        updated_at=slot.updated_at,
    )


async def _get_doctor_for_user(db: AsyncSession, user: User) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.user_id == user.id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_NOT_FOUND", message="Doctor profile not found.")
    return doctor


async def _get_owned_chamber(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID
) -> tuple[Doctor, Chamber]:
    doctor = await _get_doctor_for_user(db, user)
    chamber = (
        await db.execute(
            select(Chamber).where(Chamber.id == chamber_id, Chamber.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if chamber is None:
        raise NotFoundError(code="CHAMBER_NOT_FOUND", message="Chamber not found.")
    if chamber.doctor_id != doctor.id:
        raise ForbiddenError(
            code="NOT_OWNER",
            message="You do not have permission to manage schedules for this chamber.",
        )
    return doctor, chamber


async def _get_owned_schedule(
    db: AsyncSession, *, chamber_id: uuid.UUID, schedule_id: uuid.UUID
) -> ChamberSchedule:
    schedule = (
        await db.execute(
            select(ChamberSchedule)
            .options(selectinload(ChamberSchedule.breaks))
            .where(
                ChamberSchedule.id == schedule_id,
                ChamberSchedule.chamber_id == chamber_id,
                ChamberSchedule.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if schedule is None:
        raise NotFoundError(code="SCHEDULE_NOT_FOUND", message="Schedule not found.")
    return schedule


async def _ensure_no_schedule_overlap(
    db: AsyncSession,
    *,
    chamber_id: uuid.UUID,
    weekday: int,
    open_time: time,
    close_time: time,
    exclude_schedule_id: uuid.UUID | None = None,
) -> None:
    stmt = select(ChamberSchedule).where(
        ChamberSchedule.chamber_id == chamber_id,
        ChamberSchedule.weekday == weekday,
        ChamberSchedule.deleted_at.is_(None),
        ChamberSchedule.is_active.is_(True),
    )
    if exclude_schedule_id is not None:
        stmt = stmt.where(ChamberSchedule.id != exclude_schedule_id)
    existing = (await db.execute(stmt)).scalars().all()
    for row in existing:
        if row.open_time < close_time and open_time < row.close_time:
            raise ConflictError(
                code="SCHEDULE_OVERLAP",
                message="Schedule hours overlap an existing active schedule on this weekday.",
            )


async def list_chamber_schedules(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID
) -> list[ScheduleOut]:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    rows = (
        await db.execute(
            select(ChamberSchedule)
            .options(selectinload(ChamberSchedule.breaks))
            .where(
                ChamberSchedule.chamber_id == chamber.id,
                ChamberSchedule.deleted_at.is_(None),
            )
            .order_by(ChamberSchedule.weekday.asc(), ChamberSchedule.open_time.asc())
        )
    ).scalars().all()
    return [_to_schedule_out(row) for row in rows]


async def create_chamber_schedule(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID, payload: ScheduleCreate
) -> ScheduleOut:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    if payload.is_active:
        await _ensure_no_schedule_overlap(
            db,
            chamber_id=chamber.id,
            weekday=payload.weekday,
            open_time=payload.open_time,
            close_time=payload.close_time,
        )
    schedule = ChamberSchedule(
        chamber_id=chamber.id,
        weekday=payload.weekday,
        open_time=payload.open_time,
        close_time=payload.close_time,
        slot_duration_override_minutes=payload.slot_duration_override_minutes,
        is_active=payload.is_active,
    )
    db.add(schedule)
    await db.flush()
    for brk in payload.breaks:
        db.add(
            ChamberBreak(
                schedule_id=schedule.id,
                start_time=brk.start_time,
                end_time=brk.end_time,
                label=brk.label.strip() if brk.label else None,
            )
        )
    await db.commit()
    reloaded = await _get_owned_schedule(db, chamber_id=chamber.id, schedule_id=schedule.id)
    return _to_schedule_out(reloaded)


async def update_chamber_schedule(
    db: AsyncSession,
    *,
    user: User,
    chamber_id: uuid.UUID,
    schedule_id: uuid.UUID,
    payload: ScheduleUpdate,
) -> ScheduleOut:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    schedule = await _get_owned_schedule(db, chamber_id=chamber.id, schedule_id=schedule_id)

    next_weekday = payload.weekday if payload.weekday is not None else schedule.weekday
    next_open = payload.open_time if payload.open_time is not None else schedule.open_time
    next_close = payload.close_time if payload.close_time is not None else schedule.close_time
    next_active = payload.is_active if payload.is_active is not None else schedule.is_active

    if next_close <= next_open:
        raise BadRequestError(
            code="INVALID_SCHEDULE_WINDOW",
            message="close_time must be after open_time.",
        )
    for brk in schedule.breaks:
        if brk.start_time < next_open or brk.end_time > next_close:
            raise BadRequestError(
                code="BREAK_OUTSIDE_HOURS",
                message="Existing breaks must fall inside updated schedule hours.",
            )
    if next_active:
        await _ensure_no_schedule_overlap(
            db,
            chamber_id=chamber.id,
            weekday=next_weekday,
            open_time=next_open,
            close_time=next_close,
            exclude_schedule_id=schedule.id,
        )

    schedule.weekday = next_weekday
    schedule.open_time = next_open
    schedule.close_time = next_close
    schedule.is_active = next_active
    if "slot_duration_override_minutes" in payload.model_fields_set:
        schedule.slot_duration_override_minutes = payload.slot_duration_override_minutes

    await db.commit()
    reloaded = await _get_owned_schedule(db, chamber_id=chamber.id, schedule_id=schedule.id)
    return _to_schedule_out(reloaded)


async def create_batch_chamber_schedules(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID, payload: BatchScheduleCreate
) -> list[ScheduleOut]:
    """Configure weekly schedule across multiple days (e.g. Mon-Sat) preserving appointments."""
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    unique_weekdays = sorted(set(payload.weekdays))

    if payload.replace_existing_for_weekdays:
        now = _utcnow()
        existing_rows = (
            await db.execute(
                select(ChamberSchedule).where(
                    ChamberSchedule.chamber_id == chamber.id,
                    ChamberSchedule.weekday.in_(unique_weekdays),
                    ChamberSchedule.deleted_at.is_(None),
                )
            )
        ).scalars().all()
        for existing in existing_rows:
            existing.deleted_at = now
        await db.flush()

    for wd in unique_weekdays:
        if payload.is_active and not payload.replace_existing_for_weekdays:
            await _ensure_no_schedule_overlap(
                db,
                chamber_id=chamber.id,
                weekday=wd,
                open_time=payload.open_time,
                close_time=payload.close_time,
            )
        schedule = ChamberSchedule(
            chamber_id=chamber.id,
            weekday=wd,
            open_time=payload.open_time,
            close_time=payload.close_time,
            slot_duration_override_minutes=payload.slot_duration_override_minutes,
            is_active=payload.is_active,
        )
        db.add(schedule)
        await db.flush()
        for brk in payload.breaks:
            db.add(
                ChamberBreak(
                    schedule_id=schedule.id,
                    start_time=brk.start_time,
                    end_time=brk.end_time,
                    label=brk.label.strip() if brk.label else None,
                )
            )

    await db.commit()
    return await list_chamber_schedules(db, user=user, chamber_id=chamber.id)


async def list_date_overrides(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID
) -> list[DateOverrideOut]:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    rows = (
        await db.execute(
            select(DateAvailabilityOverride)
            .where(DateAvailabilityOverride.chamber_id == chamber.id)
            .order_by(DateAvailabilityOverride.override_date.asc())
        )
    ).scalars().all()
    return [_to_override_out(row) for row in rows]


async def upsert_date_override(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID, payload: DateOverrideCreate
) -> DateOverrideOut:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    existing = (
        await db.execute(
            select(DateAvailabilityOverride).where(
                DateAvailabilityOverride.chamber_id == chamber.id,
                DateAvailabilityOverride.override_date == payload.override_date,
            )
        )
    ).scalar_one_or_none()
    breaks_payload = [
        {
            "start_time": b.start_time.strftime("%H:%M"),
            "end_time": b.end_time.strftime("%H:%M"),
            **({"label": b.label.strip()} if b.label else {}),
        }
        for b in payload.breaks
    ]
    cleaned_reason = payload.reason.strip() if payload.reason else None
    if existing is None:
        existing = DateAvailabilityOverride(
            chamber_id=chamber.id,
            override_date=payload.override_date,
            is_available=payload.is_available,
            open_time=payload.open_time if payload.is_available else None,
            close_time=payload.close_time if payload.is_available else None,
            slot_duration_override_minutes=(
                payload.slot_duration_override_minutes if payload.is_available else None
            ),
            breaks_json=breaks_payload if payload.is_available else None,
            reason=cleaned_reason,
        )
        db.add(existing)
    else:
        existing.is_available = payload.is_available
        existing.open_time = payload.open_time if payload.is_available else None
        existing.close_time = payload.close_time if payload.is_available else None
        existing.slot_duration_override_minutes = (
            payload.slot_duration_override_minutes if payload.is_available else None
        )
        existing.breaks_json = breaks_payload if payload.is_available else None
        existing.reason = cleaned_reason
        existing.updated_at = _utcnow()

    await db.commit()
    await db.refresh(existing)
    return _to_override_out(existing)


async def delete_date_override(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID, override_id: uuid.UUID
) -> None:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    existing = (
        await db.execute(
            select(DateAvailabilityOverride).where(
                DateAvailabilityOverride.id == override_id,
                DateAvailabilityOverride.chamber_id == chamber.id,
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        raise NotFoundError(code="OVERRIDE_NOT_FOUND", message="Date override not found.")
    await db.delete(existing)
    await db.commit()


async def delete_chamber_schedule(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID, schedule_id: uuid.UUID
) -> None:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    schedule = await _get_owned_schedule(db, chamber_id=chamber.id, schedule_id=schedule_id)
    schedule.deleted_at = _utcnow()
    schedule.is_active = False
    await db.commit()


async def add_chamber_break(
    db: AsyncSession,
    *,
    user: User,
    chamber_id: uuid.UUID,
    schedule_id: uuid.UUID,
    payload: BreakCreate,
) -> BreakOut:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    schedule = await _get_owned_schedule(db, chamber_id=chamber.id, schedule_id=schedule_id)

    if payload.start_time < schedule.open_time or payload.end_time > schedule.close_time:
        raise BadRequestError(
            code="BREAK_OUTSIDE_HOURS",
            message="Break times must fall inside schedule open_time and close_time.",
        )
    for existing in schedule.breaks:
        if existing.start_time < payload.end_time and payload.start_time < existing.end_time:
            raise ConflictError(
                code="BREAK_OVERLAP",
                message="Break overlaps an existing break on this schedule.",
            )

    brk = ChamberBreak(
        schedule_id=schedule.id,
        start_time=payload.start_time,
        end_time=payload.end_time,
        label=payload.label.strip() if payload.label else None,
    )
    db.add(brk)
    await db.commit()
    await db.refresh(brk)
    return _to_break_out(brk)


async def delete_chamber_break(
    db: AsyncSession,
    *,
    user: User,
    chamber_id: uuid.UUID,
    schedule_id: uuid.UUID,
    break_id: uuid.UUID,
) -> None:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    schedule = await _get_owned_schedule(db, chamber_id=chamber.id, schedule_id=schedule_id)
    brk = next((b for b in schedule.breaks if b.id == break_id), None)
    if brk is None:
        raise NotFoundError(code="BREAK_NOT_FOUND", message="Schedule break not found.")
    await db.delete(brk)
    await db.commit()


async def list_doctor_leaves(db: AsyncSession, *, user: User) -> list[LeaveOut]:
    doctor = await _get_doctor_for_user(db, user)
    rows = (
        await db.execute(
            select(DoctorLeave)
            .where(DoctorLeave.doctor_id == doctor.id, DoctorLeave.deleted_at.is_(None))
            .order_by(DoctorLeave.start_date.asc())
        )
    ).scalars().all()
    return [_to_leave_out(row) for row in rows]


async def create_doctor_leave(
    db: AsyncSession, *, user: User, payload: LeaveCreate
) -> LeaveOut:
    doctor = await _get_doctor_for_user(db, user)
    if payload.chamber_id is not None:
        await _get_owned_chamber(db, user=user, chamber_id=payload.chamber_id)

    leave = DoctorLeave(
        doctor_id=doctor.id,
        chamber_id=payload.chamber_id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        reason=payload.reason.strip() if payload.reason else None,
    )
    db.add(leave)
    await db.commit()
    await db.refresh(leave)
    return _to_leave_out(leave)


async def delete_doctor_leave(
    db: AsyncSession, *, user: User, leave_id: uuid.UUID
) -> None:
    doctor = await _get_doctor_for_user(db, user)
    leave = (
        await db.execute(
            select(DoctorLeave).where(
                DoctorLeave.id == leave_id,
                DoctorLeave.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if leave is None:
        raise NotFoundError(code="LEAVE_NOT_FOUND", message="Leave entry not found.")
    if leave.doctor_id != doctor.id:
        raise ForbiddenError(code="NOT_OWNER", message="You cannot delete another doctor's leave.")
    leave.deleted_at = _utcnow()
    await db.commit()


async def toggle_slot_by_id(
    db: AsyncSession,
    *,
    user: User,
    slot_id: uuid.UUID,
    target_status: Literal["OPEN", "CLOSED"],
) -> SlotOut:
    slot = (
        await db.execute(
            select(AppointmentSlot).where(AppointmentSlot.id == slot_id).with_for_update()
        )
    ).scalar_one_or_none()
    if slot is None:
        raise NotFoundError(code="SLOT_NOT_FOUND", message="Slot not found.")
    await _get_owned_chamber(db, user=user, chamber_id=slot.chamber_id)
    if slot.status == "BOOKED":
        raise ConflictError(
            code="SLOT_BOOKED",
            message="Booked slots cannot be manually closed or reopened.",
        )
    slot.status = target_status
    slot.updated_by_user_id = user.id
    slot.updated_at = _utcnow()
    await db.commit()
    await db.refresh(slot)
    return _to_slot_out(slot)


async def toggle_chamber_slot_by_range(
    db: AsyncSession,
    *,
    user: User,
    chamber_id: uuid.UUID,
    slot_start: datetime,
    slot_end: datetime,
    target_status: Literal["OPEN", "CLOSED"],
) -> SlotOut:
    _, chamber = await _get_owned_chamber(db, user=user, chamber_id=chamber_id)
    start_utc = _to_utc(slot_start)
    end_utc = _to_utc(slot_end)
    requested_range = Range(start_utc, end_utc, bounds="[)")

    overlapping = (
        await db.execute(
            select(AppointmentSlot)
            .where(
                AppointmentSlot.chamber_id == chamber.id,
                AppointmentSlot.slot_range.op("&&")(requested_range),
            )
            .with_for_update()
        )
    ).scalars().all()

    for existing in overlapping:
        if existing.status == "BOOKED":
            raise ConflictError(
                code="SLOT_BOOKED",
                message="Booked slots cannot be manually closed or reopened.",
            )

    exact = next(
        (
            row
            for row in overlapping
            if _to_utc(row.slot_range.lower) == start_utc
            and _to_utc(row.slot_range.upper) == end_utc
        ),
        None,
    )
    if exact is not None:
        exact.status = target_status
        exact.updated_by_user_id = user.id
        exact.updated_at = _utcnow()
        await db.commit()
        await db.refresh(exact)
        return _to_slot_out(exact)

    if overlapping:
        raise ConflictError(
            code="SLOT_OVERLAP",
            message="Requested slot window overlaps another materialized slot.",
        )

    created = AppointmentSlot(
        chamber_id=chamber.id,
        slot_range=requested_range,
        status=target_status,
        updated_by_user_id=user.id,
    )
    db.add(created)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise ConflictError(
            code="SLOT_OVERLAP",
            message="Requested slot window overlaps another materialized slot.",
        ) from exc
    await db.refresh(created)
    return _to_slot_out(created)


async def compute_chamber_days_for_range(
    db: AsyncSession,
    *,
    chamber: Chamber,
    from_date: date,
    to_date: date,
    include_unavailable: bool = False,
    now_utc: datetime | None = None,
) -> list[GeneratedDay]:
    schedule_rows = (
        await db.execute(
            select(ChamberSchedule)
            .options(selectinload(ChamberSchedule.breaks))
            .where(
                ChamberSchedule.chamber_id == chamber.id,
                ChamberSchedule.deleted_at.is_(None),
                ChamberSchedule.is_active.is_(True),
            )
        )
    ).scalars().all()

    leave_rows = (
        await db.execute(
            select(DoctorLeave).where(
                DoctorLeave.doctor_id == chamber.doctor_id,
                DoctorLeave.deleted_at.is_(None),
                or_(DoctorLeave.chamber_id.is_(None), DoctorLeave.chamber_id == chamber.id),
                DoctorLeave.start_date <= to_date,
                DoctorLeave.end_date >= from_date,
            )
        )
    ).scalars().all()

    query_start = datetime.combine(from_date - timedelta(days=1), time.min, tzinfo=UTC)
    query_end = datetime.combine(to_date + timedelta(days=2), time.max, tzinfo=UTC)
    query_range = Range(query_start, query_end, bounds="[)")
    effective_now = now_utc or _utcnow()

    slot_rows = (
        await db.execute(
            select(AppointmentSlot).where(
                AppointmentSlot.chamber_id == chamber.id,
                AppointmentSlot.slot_range.op("&&")(query_range),
            )
        )
    ).scalars().all()

    expired_slot_ids = set(
        (
            await db.execute(
                select(Appointment.slot_id).where(
                    Appointment.chamber_id == chamber.id,
                    Appointment.status == "PENDING",
                    Appointment.expires_at.is_not(None),
                    Appointment.expires_at <= effective_now,
                    Appointment.slot_id.is_not(None),
                    Appointment.slot_range.op("&&")(query_range),
                )
            )
        ).scalars().all()
    )

    override_rows = (
        await db.execute(
            select(DateAvailabilityOverride).where(
                DateAvailabilityOverride.chamber_id == chamber.id,
                DateAvailabilityOverride.override_date >= from_date,
                DateAvailabilityOverride.override_date <= to_date,
            )
        )
    ).scalars().all()

    policy = await get_scheduling_policy(db)
    rules = [
        ScheduleRuleInput(
            id=row.id,
            weekday=row.weekday,
            open_time=row.open_time,
            close_time=row.close_time,
            slot_duration_override_minutes=row.slot_duration_override_minutes,
            breaks=tuple(
                BreakWindowInput(start_time=b.start_time, end_time=b.end_time, label=b.label)
                for b in row.breaks
            ),
        )
        for row in schedule_rows
    ]
    leaves = [LeaveWindowInput(start_date=lv.start_date, end_date=lv.end_date) for lv in leave_rows]
    date_overrides = [
        DateOverrideInput(
            override_date=ovr.override_date,
            is_available=ovr.is_available,
            open_time=ovr.open_time,
            close_time=ovr.close_time,
            slot_duration_override_minutes=ovr.slot_duration_override_minutes,
            breaks=tuple(
                BreakWindowInput(
                    start_time=time.fromisoformat(str(item["start_time"])),
                    end_time=time.fromisoformat(str(item["end_time"])),
                    label=str(item["label"]) if item.get("label") else None,
                )
                for item in (ovr.breaks_json or [])
                if isinstance(item, dict) and "start_time" in item and "end_time" in item
            ),
        )
        for ovr in override_rows
    ]
    materialized = [
        MaterializedSlotInput(
            id=sl.id,
            start_utc=_to_utc(sl.slot_range.lower),
            end_utc=_to_utc(sl.slot_range.upper),
            status="OPEN" if sl.id in expired_slot_ids else sl.status,  # type: ignore[arg-type]
        )
        for sl in slot_rows
    ]

    return generate_chamber_availability(
        from_date=from_date,
        to_date=to_date,
        chamber_timezone=chamber.timezone,
        default_duration_minutes=chamber.slot_duration_minutes,
        schedules=rules,
        leaves=leaves,
        materialized_slots=materialized,
        now_utc=effective_now,
        booking_min_lead_minutes=policy.booking_min_lead_minutes,
        booking_max_advance_days=policy.booking_max_advance_days,
        include_unavailable=include_unavailable,
        date_overrides=date_overrides,
    )


async def get_chamber_availability(
    db: AsyncSession,
    *,
    chamber_id: uuid.UUID,
    from_date: date,
    to_date: date,
    include_unavailable: bool = False,
) -> ChamberAvailabilityOut:
    if to_date < from_date:
        raise BadRequestError(
            code="INVALID_DATE_RANGE",
            message="Query parameter 'to' cannot precede 'from'.",
        )
    if (to_date - from_date).days > 60:
        raise BadRequestError(
            code="DATE_RANGE_TOO_LARGE",
            message="Availability range cannot exceed 60 days per request.",
        )

    chamber = (
        await db.execute(
            select(Chamber)
            .join(Doctor, Doctor.id == Chamber.doctor_id)
            .where(
                Chamber.id == chamber_id,
                Chamber.deleted_at.is_(None),
                Chamber.is_active.is_(True),
                Doctor.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if chamber is None:
        raise NotFoundError(code="CHAMBER_NOT_FOUND", message="Active chamber not found.")

    generated_days = await compute_chamber_days_for_range(
        db,
        chamber=chamber,
        from_date=from_date,
        to_date=to_date,
        include_unavailable=include_unavailable,
    )
    return ChamberAvailabilityOut(
        chamber_id=chamber.id,
        timezone=chamber.timezone,
        slot_duration_minutes=chamber.slot_duration_minutes,
        days=[
            AvailabilityDayOut(
                date=d.day,
                weekday=d.weekday,
                is_on_leave=d.is_on_leave,
                slots=[
                    AvailabilitySlotOut(
                        slot_id=s.slot_id,
                        slot_start=s.slot_start,
                        slot_end=s.slot_end,
                        local_start=s.local_start,
                        local_end=s.local_end,
                        status=s.status,
                    )
                    for s in d.slots
                ],
            )
            for d in generated_days
        ],
    )
