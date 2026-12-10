"""Phase 5 scheduling, concurrent booking, idempotency, lifecycle, and dashboard tests."""

import asyncio
import os
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app
from app.modules.appointments.models import Appointment, AppointmentStatusHistory
from app.modules.notifications.models import NotificationOutbox

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for live PostgreSQL/Redis tests.",
)


@pytest.fixture
async def appt_app(tmp_path: Path) -> AsyncIterator[object]:
    assert TEST_DATABASE_URL is not None
    assert TEST_REDIS_URL is not None

    settings = Settings(
        app_name="LOCDOCT",
        app_env="test",
        debug=False,
        log_level="WARNING",
        database_url=TEST_DATABASE_URL,
        redis_url=TEST_REDIS_URL,
        jwt_secret_key="test-jwt-secret-key-with-at-least-32-chars-ok",
        local_storage_path=str(tmp_path / "private_storage"),
    )

    engine = create_async_engine(TEST_DATABASE_URL)
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "TRUNCATE TABLE notification_outbox, idempotency_keys, "
                "appointment_reschedule_requests, appointment_status_history, appointments, "
                "appointment_slots, doctor_leaves, chamber_breaks, chamber_schedules, "
                "audit_logs, chambers, doctor_verification_documents, doctor_qualifications, "
                "patient_emergency_contacts, patient_allergies, user_sessions, "
                "patients, doctors, stored_files, users RESTART IDENTITY CASCADE"
            )
        )
        await conn.execute(
            text(
                "UPDATE system_settings SET value = '2'::jsonb "
                "WHERE key = 'cancellation_min_hours'"
            )
        )
        await conn.execute(
            text(
                "UPDATE system_settings SET value = '30'::jsonb "
                "WHERE key = 'booking_min_lead_minutes'"
            )
        )
        await conn.execute(
            text(
                "UPDATE system_settings SET value = '30'::jsonb "
                "WHERE key = 'booking_max_advance_days'"
            )
        )
    await engine.dispose()

    redis_clean = Redis.from_url(TEST_REDIS_URL)
    await redis_clean.flushdb()
    await redis_clean.aclose()

    app = create_app(settings)
    async with app.router.lifespan_context(app):
        yield app


async def _register(
    client: AsyncClient, role: str, email: str, phone: str, full_name: str
) -> str:
    resp = await client.post(
        f"/api/v1/auth/register/{role}",
        json={
            "email": email,
            "phone": phone,
            "password": "Password123",
            "full_name": full_name,
        },
    )
    assert resp.status_code == 201, resp.text
    return str(resp.json()["access_token"])


async def _setup_chamber_and_schedule(
    client: AsyncClient, doc_token: str, target_day: date
) -> tuple[str, str]:
    ch_resp = await client.post(
        "/api/v1/chambers",
        headers={"Authorization": f"Bearer {doc_token}"},
        json={
            "name": "Indiranagar Clinic",
            "address_line1": "100 Feet Rd",
            "city": "Bengaluru",
            "postal_code": "560038",
            "lat": 12.9784,
            "lng": 77.6408,
            "phone": "+919800001001",
            "consultation_fee": "600.00",
            "currency": "INR",
            "timezone": "Asia/Kolkata",
            "slot_duration_minutes": 30,
        },
    )
    assert ch_resp.status_code == 201, ch_resp.text
    chamber_id = str(ch_resp.json()["id"])

    sch_resp = await client.post(
        f"/api/v1/chambers/{chamber_id}/schedules",
        headers={"Authorization": f"Bearer {doc_token}"},
        json={
            "weekday": target_day.weekday(),
            "open_time": "09:00:00",
            "close_time": "12:00:00",
            "breaks": [{"start_time": "10:30:00", "end_time": "11:00:00", "label": "Break"}],
        },
    )
    assert sch_resp.status_code == 201, sch_resp.text
    return chamber_id, str(sch_resp.json()["id"])


async def test_concurrent_booking_allows_strictly_one_winner_and_409_others(
    appt_app: object,
) -> None:
    transport = ASGITransport(app=appt_app)  # type: ignore[arg-type]
    target_day = datetime.now(UTC).date() + timedelta(days=3)

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        doc_token = await _register(
            client, "doctor", "doc.race@example.com", "+919811100001", "Dr. Race"
        )
        chamber_id, _ = await _setup_chamber_and_schedule(client, doc_token, target_day)

        avail_resp = await client.get(
            f"/api/v1/chambers/{chamber_id}/availability",
            params={"from": target_day.isoformat(), "to": target_day.isoformat()},
        )
        assert avail_resp.status_code == 200
        slots = avail_resp.json()["days"][0]["slots"]
        assert len(slots) >= 3
        chosen = slots[0]

        patient_tokens: list[str] = []
        assert TEST_REDIS_URL is not None
        for idx in range(10):
            if idx == 5:
                r_flush = Redis.from_url(TEST_REDIS_URL)
                await r_flush.flushdb()
                await r_flush.aclose()
            tok = await _register(
                client,
                "patient",
                f"racer{idx}@example.com",
                f"+9198111001{idx:02d}",
                f"Patient {idx}",
            )
            patient_tokens.append(tok)

    async def attempt_book(idx: int, token: str) -> tuple[int, str | None]:
        async with AsyncClient(transport=transport, base_url="http://test") as c:
            resp = await c.post(
                "/api/v1/appointments",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Idempotency-Key": f"race-key-{idx}-{uuid.uuid4()}",
                },
                json={
                    "chamber_id": chamber_id,
                    "slot_start": chosen["slot_start"],
                    "slot_end": chosen["slot_end"],
                    "reason": f"Checkup {idx}",
                },
            )
            code = None if resp.status_code == 201 else resp.json()["error"]["code"]
            return resp.status_code, code

    results = await asyncio.gather(
        *[attempt_book(idx, tok) for idx, tok in enumerate(patient_tokens)]
    )
    created = [r for r in results if r[0] == 201]
    conflicts = [r for r in results if r[0] == 409]
    assert len(created) == 1, results
    assert len(conflicts) == 9, results
    assert all(code in ("SLOT_TAKEN", "SLOT_UNAVAILABLE") for _, code in conflicts)

    async with appt_app.state.session_factory() as db:  # type: ignore[attr-defined]
        appts = (await db.execute(select(Appointment))).scalars().all()
        assert len(appts) == 1


async def test_idempotency_lifecycle_history_outbox_cancellation_and_dashboard(
    appt_app: object,
) -> None:
    transport = ASGITransport(app=appt_app)  # type: ignore[arg-type]
    target_day = datetime.now(UTC).date() + timedelta(days=4)

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        doc_token = await _register(
            client, "doctor", "doc.life@example.com", "+919822200001", "Dr. Life"
        )
        other_doc_token = await _register(
            client, "doctor", "doc.other@example.com", "+919822200002", "Dr. Stranger"
        )
        pat_token = await _register(
            client, "patient", "pat.life@example.com", "+919822200003", "Asha Verma"
        )
        other_pat_token = await _register(
            client, "patient", "pat.other@example.com", "+919822200004", "Other Pat"
        )

        chamber_id, _ = await _setup_chamber_and_schedule(client, doc_token, target_day)

        # Ownership check on schedule creation
        bad_sched = await client.post(
            f"/api/v1/chambers/{chamber_id}/schedules",
            headers={"Authorization": f"Bearer {other_doc_token}"},
            json={
                "weekday": target_day.weekday(),
                "open_time": "14:00:00",
                "close_time": "16:00:00",
            },
        )
        assert bad_sched.status_code == 403
        assert bad_sched.json()["error"]["code"] == "NOT_OWNER"

        avail = (
            await client.get(
                f"/api/v1/chambers/{chamber_id}/availability",
                params={"from": target_day.isoformat(), "to": target_day.isoformat()},
            )
        ).json()
        slots = avail["days"][0]["slots"]
        assert len(slots) >= 4
        slot_a, slot_b, slot_c = slots[0], slots[1], slots[2]

        # Doctor manually closes slot_c and verifies it disappears from public availability
        close_resp = await client.post(
            f"/api/v1/chambers/{chamber_id}/slots/close",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={"slot_start": slot_c["slot_start"], "slot_end": slot_c["slot_end"]},
        )
        assert close_resp.status_code == 200
        closed_slot_id = close_resp.json()["id"]

        avail_after_close = (
            await client.get(
                f"/api/v1/chambers/{chamber_id}/availability",
                params={"from": target_day.isoformat(), "to": target_day.isoformat()},
            )
        ).json()
        assert all(
            s["slot_start"] != slot_c["slot_start"]
            for s in avail_after_close["days"][0]["slots"]
        )

        # Reopen via /slots/{id}/open
        open_resp = await client.post(
            f"/api/v1/slots/{closed_slot_id}/open",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert open_resp.status_code == 200

        # Idempotent booking on slot_a
        idem_key = "idem-patient-slot-a"
        book1 = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_token}", "Idempotency-Key": idem_key},
            json={
                "chamber_id": chamber_id,
                "slot_start": slot_a["slot_start"],
                "slot_end": slot_a["slot_end"],
                "reason": "Fever",
            },
        )
        assert book1.status_code == 201
        appt_id = book1.json()["id"]

        # Exact replay returns same appointment
        book2 = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_token}", "Idempotency-Key": idem_key},
            json={
                "chamber_id": chamber_id,
                "slot_start": slot_a["slot_start"],
                "slot_end": slot_a["slot_end"],
                "reason": "Fever",
            },
        )
        assert book2.status_code == 201
        assert book2.json()["id"] == appt_id

        # Same key with different payload -> 409 IDEMPOTENCY_CONFLICT
        conflict_idem = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_token}", "Idempotency-Key": idem_key},
            json={
                "chamber_id": chamber_id,
                "slot_start": slot_b["slot_start"],
                "slot_end": slot_b["slot_end"],
                "reason": "Changed",
            },
        )
        assert conflict_idem.status_code == 409
        assert conflict_idem.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

        # Booked slot cannot be manually closed
        booked_slot_id = book1.json()["slot_id"]
        assert (
            await client.post(
                f"/api/v1/slots/{booked_slot_id}/close",
                headers={"Authorization": f"Bearer {doc_token}"},
            )
        ).status_code == 409

        # Other patient/doctor cannot read appointment detail
        assert (
            await client.get(
                f"/api/v1/appointments/{appt_id}",
                headers={"Authorization": f"Bearer {other_pat_token}"},
            )
        ).status_code == 403
        assert (
            await client.post(
                f"/api/v1/appointments/{appt_id}/confirm",
                headers={"Authorization": f"Bearer {other_doc_token}"},
            )
        ).status_code == 403

        # Confirm -> patient reschedule request -> doctor reschedule -> complete
        conf = await client.post(
            f"/api/v1/appointments/{appt_id}/confirm",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert conf.status_code == 200
        assert conf.json()["status"] == "CONFIRMED"

        resched_req = await client.post(
            f"/api/v1/appointments/{appt_id}/reschedule-request",
            headers={"Authorization": f"Bearer {pat_token}"},
            json={
                "proposed_slot_start": slot_b["slot_start"],
                "proposed_slot_end": slot_b["slot_end"],
                "reason": "Traffic delay",
            },
        )
        assert resched_req.status_code == 201

        resched = await client.post(
            f"/api/v1/appointments/{appt_id}/reschedule",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "new_slot_start": slot_b["slot_start"],
                "new_slot_end": slot_b["slot_end"],
                "reason": "Approved request",
            },
        )
        assert resched.status_code == 200
        assert resched.json()["slot_start"] == slot_b["slot_start"]

        comp = await client.post(
            f"/api/v1/appointments/{appt_id}/complete",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert comp.status_code == 200
        assert comp.json()["status"] == "COMPLETED"

        # Illegal transition from terminal COMPLETED -> CANCELLED rejected
        bad_trans = await client.post(
            f"/api/v1/appointments/{appt_id}/cancel",
            headers={"Authorization": f"Bearer {pat_token}"},
            json={"reason": "Too late"},
        )
        assert bad_trans.status_code == 409
        assert bad_trans.json()["error"]["code"] == "INVALID_TRANSITION"

        # Verify complete status history + outbox events
        detail = (
            await client.get(
                f"/api/v1/appointments/{appt_id}",
                headers={"Authorization": f"Bearer {pat_token}"},
            )
        ).json()
        assert [(h["from_status"], h["to_status"]) for h in detail["history"]] == [
            (None, "PENDING"),
            ("PENDING", "CONFIRMED"),
            ("CONFIRMED", "CONFIRMED"),  # reschedule history entry with slot ranges
            ("CONFIRMED", "COMPLETED"),
        ]
        assert detail["history"][2]["to_slot_start"] == slot_b["slot_start"]

        async with appt_app.state.session_factory() as db:  # type: ignore[attr-defined]
            events = (
                await db.execute(select(NotificationOutbox.event_type))
            ).scalars().all()
            assert "AppointmentRequested" in events
            assert "AppointmentConfirmed" in events
            assert "AppointmentRescheduled" in events
            assert "AppointmentCompleted" in events

        # Old slot_a is now freed and bookable; test cancellation window enforcement
        book_freed = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {other_pat_token}", "Idempotency-Key": "freed-a"},
            json={
                "chamber_id": chamber_id,
                "slot_start": slot_a["slot_start"],
                "slot_end": slot_a["slot_end"],
                "reason": "Follow up",
            },
        )
        assert book_freed.status_code == 201
        appt2_id = book_freed.json()["id"]

        # Raise cancellation_min_hours so patient cancellation is blocked by window policy
        async with appt_app.state.session_factory() as db:  # type: ignore[attr-defined]
            await db.execute(
                text(
                    "UPDATE system_settings SET value = '500'::jsonb "
                    "WHERE key = 'cancellation_min_hours'"
                )
            )
            await db.commit()

        blocked_cancel = await client.post(
            f"/api/v1/appointments/{appt2_id}/cancel",
            headers={"Authorization": f"Bearer {other_pat_token}"},
            json={"reason": "Last minute"},
        )
        assert blocked_cancel.status_code == 422
        assert blocked_cancel.json()["error"]["code"] == "CANCELLATION_WINDOW_PASSED"

        # Doctor dashboard returns counts & recent activity without any earnings fields
        dash = await client.get(
            "/api/v1/doctor/dashboard",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert dash.status_code == 200
        dash_json = dash.json()
        assert dash_json["counts"]["total_completed"] == 1
        assert dash_json["counts"]["pending_count"] == 1
        assert dash_json["counts"]["total_patients"] == 2
        assert "earnings" not in dash_json and "earnings" not in dash_json["counts"]
        assert "revenue" not in dash_json and "revenue" not in dash_json["counts"]

        # History rows count check across both appointments
        async with appt_app.state.session_factory() as db:  # type: ignore[attr-defined]
            hist_count = len((await db.execute(select(AppointmentStatusHistory))).scalars().all())
            assert hist_count == 5


async def test_batch_schedule_overrides_pending_expiry_auto_confirm_notes_and_daily_schedule(
    appt_app: object,
) -> None:
    transport = ASGITransport(app=appt_app)  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        doc_token = await _register(
            client, "doctor", "daily.doc@example.com", "+919866600001", "Dr. Rahul Sharma"
        )
        pat_a = await _register(
            client, "patient", "daily.pat1@example.com", "+919866600002", "Aditi Sharma"
        )
        pat_b = await _register(
            client, "patient", "daily.pat2@example.com", "+919866600003", "Riya Das"
        )

        # Create chamber with 30-min slots
        ch_resp = await client.post(
            "/api/v1/chambers",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "name": "Sharma Clinic",
                "address_line1": "12 Park St",
                "city": "Kolkata",
                "postal_code": "700016",
                "phone": "+919866600010",
                "consultation_fee": "500.00",
                "currency": "INR",
                "timezone": "Asia/Kolkata",
                "slot_duration_minutes": 30,
                "lat": 22.5515,
                "lng": 88.3532,
            },
        )
        assert ch_resp.status_code == 201
        chamber_id = ch_resp.json()["id"]

        # Configure Mon-Sat morning & evening sessions via batch endpoint
        batch_morn = await client.post(
            f"/api/v1/chambers/{chamber_id}/schedules/batch",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "weekdays": [0, 1, 2, 3, 4, 5],
                "open_time": "09:00",
                "close_time": "11:00",
                "slot_duration_override_minutes": 30,
                "breaks": [],
            },
        )
        assert batch_morn.status_code == 201
        assert len(batch_morn.json()) == 6

        # Pick tomorrow (if Sunday, add 1 more day -> Monday)
        target_day = datetime.now(UTC).date() + timedelta(days=2)
        if target_day.weekday() == 6:
            target_day += timedelta(days=1)

        # Override target_day with special hours 10:00..11:30 (3 slots: 10:00, 10:30, 11:00)
        ovr_resp = await client.put(
            f"/api/v1/chambers/{chamber_id}/overrides",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "override_date": target_day.isoformat(),
                "is_available": True,
                "open_time": "10:00",
                "close_time": "11:30",
                "reason": "Special clinic hours",
            },
        )
        assert ovr_resp.status_code == 200

        avail = (
            await client.get(
                f"/api/v1/chambers/{chamber_id}/availability",
                params={"from": target_day.isoformat(), "to": target_day.isoformat()},
            )
        ).json()
        slots = avail["days"][0]["slots"]
        assert [s["local_start"] for s in slots] == ["10:00", "10:30", "11:00"]

        # Manual approval (auto_confirm=False, pending_expiry_minutes=5) -> creates PENDING hold
        pol_resp = await client.put(
            "/api/v1/doctors/me/booking-settings",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={"auto_confirm_appointments": False, "pending_expiry_minutes": 5},
        )
        assert pol_resp.status_code == 200

        hold_book = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_a}", "Idempotency-Key": "hold-slot-1"},
            json={
                "chamber_id": chamber_id,
                "slot_start": slots[0]["slot_start"],
                "slot_end": slots[0]["slot_end"],
                "reason": "Routine check",
            },
        )
        assert hold_book.status_code == 201
        hold_appt = hold_book.json()
        assert hold_appt["status"] == "PENDING"
        assert hold_appt["expires_at"] is not None

        # Second patient blocked while PENDING hold active
        blocked = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_b}", "Idempotency-Key": "hold-slot-1-b"},
            json={
                "chamber_id": chamber_id,
                "slot_start": slots[0]["slot_start"],
                "slot_end": slots[0]["slot_end"],
            },
        )
        assert blocked.status_code == 409

        # Expire the pending hold in DB -> slot releases automatically
        async with appt_app.state.session_factory() as db:  # type: ignore[attr-defined]
            await db.execute(
                text(
                    "UPDATE appointments SET expires_at = now() - interval '1 minute' "
                    "WHERE id = :id"
                ),
                {"id": hold_appt["id"]},
            )
            await db.commit()

        # Enable auto-confirm and verify pat_b claims the released slot as CONFIRMED
        assert (
            await client.put(
                "/api/v1/doctors/me/booking-settings",
                headers={"Authorization": f"Bearer {doc_token}"},
                json={"auto_confirm_appointments": True, "pending_expiry_minutes": 15},
            )
        ).status_code == 200

        auto_book = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_b}", "Idempotency-Key": "auto-slot-1-b"},
            json={
                "chamber_id": chamber_id,
                "slot_start": slots[0]["slot_start"],
                "slot_end": slots[0]["slot_end"],
                "reason": "Follow up",
            },
        )
        assert auto_book.status_code == 201
        confirmed_appt = auto_book.json()
        assert confirmed_appt["status"] == "CONFIRMED"
        assert confirmed_appt["expires_at"] is None
        assert "token" not in str(confirmed_appt).lower()

        # Replacing weekly rules never deletes existing confirmed appointments
        replace_batch = await client.post(
            f"/api/v1/chambers/{chamber_id}/schedules/batch",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "weekdays": [0, 1, 2, 3, 4, 5],
                "open_time": "17:00",
                "close_time": "19:00",
                "replace_existing_for_weekdays": True,
            },
        )
        assert replace_batch.status_code == 201

        # Doctor saves private notes -> hidden from patient responses
        note_resp = await client.patch(
            f"/api/v1/appointments/{confirmed_appt['id']}/notes",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={"doctor_notes": "Monitor BP weekly"},
        )
        assert note_resp.status_code == 200
        assert note_resp.json()["doctor_notes"] == "Monitor BP weekly"

        pat_detail = await client.get(
            f"/api/v1/appointments/{confirmed_appt['id']}",
            headers={"Authorization": f"Bearer {pat_b}"},
        )
        assert pat_detail.status_code == 200
        assert pat_detail.json()["doctor_notes"] is None

        # Doctor Daily Schedule merges booked CONFIRMED + cancelled hold + AVAILABLE bookable slots
        daily = await client.get(
            "/api/v1/doctor/daily-schedule",
            params={"date": target_day.isoformat()},
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert daily.status_code == 200
        djson = daily.json()
        assert djson["summary"]["confirmed_count"] == 1
        assert djson["summary"]["cancelled_count"] == 1
        assert djson["summary"]["available_slots_count"] == 2
        statuses = [entry["entry_status"] for entry in djson["entries"]]
        assert "CONFIRMED" in statuses
        assert "AVAILABLE" in statuses
        confirmed_entries = [e for e in djson["entries"] if e["entry_status"] == "CONFIRMED"]
        assert confirmed_entries[0]["appointment"]["doctor_notes"] == "Monitor BP weekly"
