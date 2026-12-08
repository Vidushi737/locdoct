"""Unit tests for the pure timezone-aware slot generation rules engine."""

import uuid
from datetime import UTC, date, datetime, time

from app.modules.scheduling.engine import (
    BreakWindowInput,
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
