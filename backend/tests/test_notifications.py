"""Phase 9 outbox worker, retry/dead-letter, reminder dedupe, and notification API tests."""

import os
from collections.abc import AsyncIterator
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app
from app.modules.notifications.models import NotificationOutbox
from app.modules.notifications.service import enqueue_due_reminders, process_outbox_batch

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for Phase 9 tests.",
)


class _FailingEmailChannel:
    async def send_email(self, *, to_email: str, subject: str, body: str) -> None:
        raise ConnectionError("SMTP relay unreachable")


@pytest.fixture
async def notif_app(tmp_path: Path) -> AsyncIterator[object]:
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
                "TRUNCATE TABLE notifications, notification_outbox, idempotency_keys, "
                "appointment_reschedule_requests, appointment_status_history, appointments, "
                "appointment_slots, doctor_leaves, chamber_breaks, chamber_schedules, "
                "audit_logs, chambers, doctor_verification_documents, doctor_qualifications, "
                "patient_emergency_contacts, patient_allergies, user_sessions, "
                "patients, doctors, stored_files, users RESTART IDENTITY CASCADE"
            )
        )
    await engine.dispose()

    redis_clean = Redis.from_url(TEST_REDIS_URL)
    await redis_clean.flushdb()
    await redis_clean.aclose()

    app = create_app(settings)
    async with app.router.lifespan_context(app):
        yield app


async def test_outbox_delivery_retry_dead_letter_and_reminder_dedupe(
    notif_app: object,
) -> None:
    async with AsyncClient(
        transport=ASGITransport(app=notif_app), base_url="http://test"
    ) as client:
        doc = await client.post(
            "/api/v1/auth/register/doctor",
            json={
                "email": "notif.doc@example.com",
                "phone": "+919444444401",
                "password": "Password123",
                "full_name": "Notif Doc",
            },
        )
        doc_token = doc.json()["access_token"]
        pat = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "notif.pat@example.com",
                "phone": "+919444444402",
                "password": "Password123",
                "full_name": "Notif Pat",
            },
        )
        pat_token = pat.json()["access_token"]

        chamber = await client.post(
            "/api/v1/chambers",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "name": "Care Clinic",
                "address_line1": "1 Park Ave",
                "city": "Pune",
                "postal_code": "411001",
                "lat": 18.5204,
                "lng": 73.8567,
                "phone": "+919800000301",
                "consultation_fee": "400.00",
                "slot_duration_minutes": 30,
            },
        )
        assert chamber.status_code == 201, chamber.text
        chamber_id = chamber.json()["id"]
        day = date.today() + timedelta(days=2)
        sch = await client.post(
            f"/api/v1/chambers/{chamber_id}/schedules",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={"weekday": day.weekday(), "open_time": "09:00:00", "close_time": "11:00:00"},
        )
        assert sch.status_code == 201, sch.text
        avail = (
            await client.get(
                f"/api/v1/chambers/{chamber_id}/availability",
                params={"from": day.isoformat(), "to": day.isoformat()},
            )
        ).json()
        chosen = avail["days"][0]["slots"][0]
        appt = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_token}", "Idempotency-Key": "notif-book-1"},
            json={
                "chamber_id": chamber_id,
                "slot_start": chosen["slot_start"],
                "slot_end": chosen["slot_end"],
                "reason": "Checkup",
            },
        )
        assert appt.status_code == 201, appt.text
        appt_id = appt.json()["id"]
        await client.post(
            f"/api/v1/appointments/{appt_id}/confirm",
            headers={"Authorization": f"Bearer {doc_token}"},
        )

        # Drain outbox batch -> delivers in-app notifications for doctor & patient
        async with notif_app.state.session_factory() as db:
            processed = await process_outbox_batch(db, settings=notif_app.state.settings)
            assert processed >= 2

        doc_notifs = await client.get(
            "/api/v1/notifications", headers={"Authorization": f"Bearer {doc_token}"}
        )
        assert doc_notifs.status_code == 200
        assert any(n["event_type"] == "AppointmentRequested" for n in doc_notifs.json())

        pat_unread = await client.get(
            "/api/v1/notifications/unread-count",
            headers={"Authorization": f"Bearer {pat_token}"},
        )
        assert pat_unread.json()["unread_count"] >= 1

        read_all = await client.post(
            "/api/v1/notifications/read-all",
            headers={"Authorization": f"Bearer {pat_token}"},
        )
        assert read_all.status_code == 200
        assert read_all.json()["unread_count"] == 0

        # Reminder dedupe: running twice inside 24h window creates reminders only once
        start_dt = datetime.fromisoformat(appt.json()["slot_start"].replace("Z", "+00:00"))
        async with notif_app.state.session_factory() as db:
            first_run = await enqueue_due_reminders(db, now=start_dt - timedelta(hours=1))
            second_run = await enqueue_due_reminders(db, now=start_dt - timedelta(hours=1))
            assert first_run == 2  # both 24h and 2h windows due
            assert second_run == 0

        # Email failure retries and transitions to DEAD after max_attempts without rollback
        async with notif_app.state.session_factory() as db:
            failing = NotificationOutbox(
                event_type="PrescriptionIssued",
                channel="EMAIL",
                payload={
                    "patient_user_id": pat.json()["user"]["id"],
                    "prescription_number": "RX-FAIL",
                },
                status="PENDING",
                idempotency_key="email-fail-test-1",
            )
            db.add(failing)
            await db.commit()
            failing_id = failing.id

        async with notif_app.state.session_factory() as db:
            await process_outbox_batch(
                db,
                settings=notif_app.state.settings,
                email_channel=_FailingEmailChannel(),
                max_attempts=1,
            )

        async with notif_app.state.session_factory() as db:
            dead_row = (
                await db.execute(
                    select(NotificationOutbox).where(NotificationOutbox.id == failing_id)
                )
            ).scalar_one()
            assert dead_row.status == "DEAD"
            assert dead_row.attempts == 1
            assert "ConnectionError" in (dead_row.last_error or "")
