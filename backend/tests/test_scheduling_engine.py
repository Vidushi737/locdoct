"""Unit tests for the pure timezone-aware slot generation rules engine."""

import uuid
from datetime import UTC, date, datetime, time

from app.modules.scheduling.engine import (
    BreakWindowInput,
    DateOverrideInput,
    LeaveWindowInput,
    MaterializedSlotInput,
    ScheduleRuleInput,
    generate_chamber_availability,
)


def test_slot_engine_breaks_leaves_lead_time_and_materialized_exclusions() -> None:
    sched_id = uuid.uuid4()
    # Monday 2026-12-14 09:00..12:00 IST with break 10:00..10:30, 30-min slots
    # Raw slots: 09:00, 09:30, [10:00 break], 10:30, 11:00, 11:30
    rules = [
        ScheduleRuleInput(
            id=sched_id,
            weekday=0,
            open_time=time(9, 0),
            close_time=time(12, 5),  # trailing 5 min edge must not emit partial slot
            breaks=(BreakWindowInput(start_time=time(10, 0), end_time=time(10, 30), label="Tea"),),
        )
    ]
    leaves = [LeaveWindowInput(start_date=date(2026, 12, 21), end_date=date(2026, 12, 21))]

    # Booked slot: 11:00..11:30 IST -> 05:30..06:00 UTC
    # Closed slot: 11:30..12:00 IST -> 06:00..06:30 UTC
    closed_id = uuid.uuid4()
    booked_id = uuid.uuid4()
    materialized = [
        MaterializedSlotInput(
            id=booked_id,
            start_utc=datetime(2026, 12, 14, 5, 30, tzinfo=UTC),
            end_utc=datetime(2026, 12, 14, 6, 0, tzinfo=UTC),
            status="BOOKED",
        ),
        MaterializedSlotInput(
            id=closed_id,
            start_utc=datetime(2026, 12, 14, 6, 0, tzinfo=UTC),
            end_utc=datetime(2026, 12, 14, 6, 30, tzinfo=UTC),
            status="CLOSED",
        ),
    ]

    # Current time = 2026-12-14 09:15 IST (03:45 UTC), min lead = 30 min -> cutoff 09:45 IST
    # So 09:00 and 09:30 IST are excluded! Remaining available slot on 2026-12-14 is ONLY 10:30 IST.
    now_utc = datetime(2026, 12, 14, 3, 45, tzinfo=UTC)

    days = generate_chamber_availability(
        from_date=date(2026, 12, 13),  # past day relative to 2026-12-14
        to_date=date(2026, 12, 22),  # 8 days out; max advance = 7 drops Dec 22!
        chamber_timezone="Asia/Kolkata",
        default_duration_minutes=30,
        schedules=rules,
        leaves=leaves,
        materialized_slots=materialized,
        now_utc=now_utc,
        booking_min_lead_minutes=30,
        booking_max_advance_days=7,
        include_unavailable=False,
    )

    by_date = {d.day: d for d in days}
    assert by_date[date(2026, 12, 13)].slots == []
    assert [s.local_start for s in by_date[date(2026, 12, 14)].slots] == ["10:30"]
    assert by_date[date(2026, 12, 21)].is_on_leave is True
    assert by_date[date(2026, 12, 21)].slots == []
    assert by_date[date(2026, 12, 22)].slots == []

    # When include_unavailable=True (for doctor slot management), BOOKED & CLOSED appear with IDs
    doc_days = generate_chamber_availability(
        from_date=date(2026, 12, 14),
        to_date=date(2026, 12, 14),
        chamber_timezone="Asia/Kolkata",
        default_duration_minutes=30,
        schedules=rules,
        leaves=[],
        materialized_slots=materialized,
        now_utc=now_utc,
        booking_min_lead_minutes=30,
        booking_max_advance_days=7,
        include_unavailable=True,
    )
    assert [(s.local_start, s.status, s.slot_id) for s in doc_days[0].slots] == [
        ("10:30", "AVAILABLE", None),
        ("11:00", "BOOKED", booked_id),
        ("11:30", "CLOSED", closed_id),
    ]


def test_slot_engine_date_overrides_special_hours_and_closed_date() -> None:
    rules = [
        ScheduleRuleInput(
            id=uuid.uuid4(),
            weekday=0,  # Monday recurring 09:00..11:00
            open_time=time(9, 0),
            close_time=time(11, 0),
        )
    ]
    overrides = [
        # Override Monday 2026-12-14 -> closed all day
        DateOverrideInput(override_date=date(2026, 12, 14), is_available=False),
        # Override Sunday 2026-12-20 -> special clinic hours 10:00..12:00 with 11:00..11:30 break
        DateOverrideInput(
            override_date=date(2026, 12, 20),
            is_available=True,
            open_time=time(10, 0),
            close_time=time(12, 0),
            slot_duration_override_minutes=30,
            breaks=(
                BreakWindowInput(start_time=time(11, 0), end_time=time(11, 30), label="Break"),
            ),
        ),
    ]
    now_utc = datetime(2026, 12, 14, 2, 0, tzinfo=UTC)  # 07:30 IST
    days = generate_chamber_availability(
        from_date=date(2026, 12, 14),
        to_date=date(2026, 12, 20),
        chamber_timezone="Asia/Kolkata",
        default_duration_minutes=30,
        schedules=rules,
        leaves=[],
        materialized_slots=[],
        now_utc=now_utc,
        booking_min_lead_minutes=15,
        booking_max_advance_days=30,
        date_overrides=overrides,
    )
    by_date = {d.day: d for d in days}
    assert by_date[date(2026, 12, 14)].is_on_leave is True
    assert by_date[date(2026, 12, 14)].slots == []
    assert [s.local_start for s in by_date[date(2026, 12, 20)].slots] == [
        "10:00",
        "10:30",
        "11:30",
    ]
