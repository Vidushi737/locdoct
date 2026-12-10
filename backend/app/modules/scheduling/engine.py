"""Pure timezone-aware hybrid slot generation engine."""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo


@dataclass(frozen=True)
class BreakWindowInput:
    start_time: time
    end_time: time
    label: str | None = None


@dataclass(frozen=True)
class ScheduleRuleInput:
    id: uuid.UUID
    weekday: int
    open_time: time
    close_time: time
    slot_duration_override_minutes: int | None = None
    breaks: tuple[BreakWindowInput, ...] = ()


@dataclass(frozen=True)
class LeaveWindowInput:
    start_date: date
    end_date: date


@dataclass(frozen=True)
class DateOverrideInput:
    override_date: date
    is_available: bool
    open_time: time | None = None
    close_time: time | None = None
    slot_duration_override_minutes: int | None = None
    breaks: tuple[BreakWindowInput, ...] = ()


@dataclass(frozen=True)
class MaterializedSlotInput:
    id: uuid.UUID
    start_utc: datetime
    end_utc: datetime
    status: Literal["OPEN", "CLOSED", "BOOKED"]


@dataclass(frozen=True)
class GeneratedSlot:
    slot_id: uuid.UUID | None
    slot_start: datetime
    slot_end: datetime
    local_start: str
    local_end: str
    status: Literal["AVAILABLE", "CLOSED", "BOOKED"]


@dataclass(frozen=True)
class GeneratedDay:
    day: date
    weekday: int
    is_on_leave: bool
    slots: list[GeneratedSlot] = field(default_factory=list)


def _overlaps(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    return a_start < b_end and b_start < a_end


def _utc_dt(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def generate_chamber_availability(
    *,
    from_date: date,
    to_date: date,
    chamber_timezone: str,
    default_duration_minutes: int,
    schedules: list[ScheduleRuleInput],
    leaves: list[LeaveWindowInput],
    materialized_slots: list[MaterializedSlotInput],
    now_utc: datetime,
    booking_min_lead_minutes: int,
    booking_max_advance_days: int,
    include_unavailable: bool = False,
    date_overrides: list[DateOverrideInput] | None = None,
) -> list[GeneratedDay]:
    """Generate availability slots minus breaks, leaves, closed/booked slots, and lead time."""
    if to_date < from_date:
        raise ValueError("to_date cannot precede from_date.")

    tz = ZoneInfo(chamber_timezone)
    now_norm = _utc_dt(now_utc)
    today_local = now_norm.astimezone(tz).date()
    max_bookable_date = today_local + timedelta(days=booking_max_advance_days)
    lead_cutoff_utc = now_norm + timedelta(minutes=booking_min_lead_minutes)

    normalized_materialized = [
        MaterializedSlotInput(
            id=m.id,
            start_utc=_utc_dt(m.start_utc),
            end_utc=_utc_dt(m.end_utc),
            status=m.status,
        )
        for m in materialized_slots
    ]

    rules_by_weekday: dict[int, list[ScheduleRuleInput]] = {d: [] for d in range(7)}
    for rule in schedules:
        rules_by_weekday.setdefault(rule.weekday, []).append(rule)
    for weekday_rules in rules_by_weekday.values():
        weekday_rules.sort(key=lambda r: r.open_time)

    overrides_by_date: dict[date, DateOverrideInput] = {
        ovr.override_date: ovr for ovr in (date_overrides or [])
    }

    days: list[GeneratedDay] = []
    cursor = from_date
    while cursor <= to_date:
        override = overrides_by_date.get(cursor)
        on_leave = any(lv.start_date <= cursor <= lv.end_date for lv in leaves) or (
            override is not None and not override.is_available
        )
        if cursor < today_local or cursor > max_bookable_date or on_leave:
            days.append(
                GeneratedDay(
                    day=cursor,
                    weekday=cursor.weekday(),
                    is_on_leave=on_leave,
                    slots=[],
                )
            )
            cursor += timedelta(days=1)
            continue

        day_slots: list[GeneratedSlot] = []
        seen_ranges: set[tuple[datetime, datetime]] = set()

        if (
            override is not None
            and override.is_available
            and override.open_time is not None
            and override.close_time is not None
        ):
            effective_rules = [
                ScheduleRuleInput(
                    id=uuid.UUID(int=0),
                    weekday=cursor.weekday(),
                    open_time=override.open_time,
                    close_time=override.close_time,
                    slot_duration_override_minutes=override.slot_duration_override_minutes,
                    breaks=override.breaks,
                )
            ]
        else:
            effective_rules = rules_by_weekday.get(cursor.weekday(), [])

        for rule in effective_rules:
            duration_min = rule.slot_duration_override_minutes or default_duration_minutes
            step = timedelta(minutes=duration_min)
            open_local = datetime.combine(cursor, rule.open_time, tzinfo=tz)
            close_local = datetime.combine(cursor, rule.close_time, tzinfo=tz)
            break_windows = [
                (
                    datetime.combine(cursor, brk.start_time, tzinfo=tz).astimezone(UTC),
                    datetime.combine(cursor, brk.end_time, tzinfo=tz).astimezone(UTC),
                )
                for brk in rule.breaks
            ]

            slot_local = open_local
            while slot_local + step <= close_local:
                slot_end_local = slot_local + step
                slot_start_utc = slot_local.astimezone(UTC)
                slot_end_utc = slot_end_local.astimezone(UTC)

                if slot_end_utc <= slot_start_utc:
                    slot_local = slot_end_local
                    continue

                if slot_start_utc < lead_cutoff_utc:
                    slot_local = slot_end_local
                    continue

                if any(
                    _overlaps(slot_start_utc, slot_end_utc, b_s, b_e)
                    for b_s, b_e in break_windows
                ):
                    slot_local = slot_end_local
                    continue

                range_key = (slot_start_utc, slot_end_utc)
                if range_key in seen_ranges:
                    slot_local = slot_end_local
                    continue
                seen_ranges.add(range_key)

                overlapping = [
                    m
                    for m in normalized_materialized
                    if _overlaps(slot_start_utc, slot_end_utc, m.start_utc, m.end_utc)
                ]

                slot_status: Literal["AVAILABLE", "CLOSED", "BOOKED"] = "AVAILABLE"
                exact_slot_id: uuid.UUID | None = None

                booked_match = next((m for m in overlapping if m.status == "BOOKED"), None)
                closed_match = next((m for m in overlapping if m.status == "CLOSED"), None)
                exact_match = next(
                    (
                        m
                        for m in overlapping
                        if m.start_utc == slot_start_utc and m.end_utc == slot_end_utc
                    ),
                    None,
                )

                if booked_match is not None:
                    slot_status = "BOOKED"
                    exact_slot_id = exact_match.id if exact_match is not None else booked_match.id
                elif closed_match is not None:
                    slot_status = "CLOSED"
                    exact_slot_id = exact_match.id if exact_match is not None else closed_match.id
                elif exact_match is not None:
                    exact_slot_id = exact_match.id

                if slot_status == "AVAILABLE" or include_unavailable:
                    day_slots.append(
                        GeneratedSlot(
                            slot_id=exact_slot_id,
                            slot_start=slot_start_utc,
                            slot_end=slot_end_utc,
                            local_start=slot_local.strftime("%H:%M"),
                            local_end=slot_end_local.strftime("%H:%M"),
                            status=slot_status,
                        )
                    )

                slot_local = slot_end_local

        day_slots.sort(key=lambda s: s.slot_start)
        days.append(
            GeneratedDay(
                day=cursor,
                weekday=cursor.weekday(),
                is_on_leave=False,
                slots=day_slots,
            )
        )
        cursor += timedelta(days=1)

    return days
