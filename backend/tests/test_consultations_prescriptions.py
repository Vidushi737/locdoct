"""Phase 6 consultation, versioned prescription, immutability, and PDF tests."""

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
from app.modules.audit.models import AuditLog
from app.modules.notifications.models import NotificationOutbox

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for Phase 6 tests.",
)


@pytest.fixture
async def clinical_app(tmp_path: Path) -> AsyncIterator[object]:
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
                "prescription_versions, prescription_items, prescriptions, diagnoses, "
                "consultations, appointment_reschedule_requests, appointment_status_history, "
                "appointments, appointment_slots, doctor_leaves, chamber_breaks, "
                "chamber_schedules, audit_logs, chambers, doctor_verification_documents, "
                "doctor_qualifications, patient_emergency_contacts, patient_allergies, "
                "user_sessions, patients, doctors, stored_files, users RESTART IDENTITY CASCADE"
            )
        )
    await engine.dispose()

    redis_clean = Redis.from_url(TEST_REDIS_URL)
    await redis_clean.flushdb()
    await redis_clean.aclose()

    app = create_app(settings)
    async with app.router.lifespan_context(app):
        yield app


async def _register(client: AsyncClient, *, role: str, email: str, phone: str, name: str) -> str:
    endpoint = (
        "/api/v1/auth/register/doctor"
        if role == "DOCTOR"
        else "/api/v1/auth/register/patient"
    )
    resp = await client.post(
        endpoint,
        json={"email": email, "phone": phone, "password": "Password123", "full_name": name},
    )
    assert resp.status_code == 201
    return str(resp.json()["access_token"])


async def _create_confirmed_appointment(
    client: AsyncClient, *, doc_token: str, pat_token: str
) -> str:
    chamber = await client.post(
        "/api/v1/chambers",
        headers={"Authorization": f"Bearer {doc_token}"},
        json={
            "name": "Apex Care Clinic",
            "address_line1": "12 MG Road",
            "city": "Bengaluru",
            "postal_code": "560001",
            "lat": 12.9716,
            "lng": 77.5946,
            "phone": "+919800000101",
            "consultation_fee": "600.00",
            "slot_duration_minutes": 30,
        },
    )
    assert chamber.status_code == 201, chamber.text
    chamber_id = chamber.json()["id"]

    target_day = date.today() + timedelta(days=2)
    sched = await client.post(
        f"/api/v1/chambers/{chamber_id}/schedules",
        headers={"Authorization": f"Bearer {doc_token}"},
        json={
            "weekday": target_day.weekday(),
            "open_time": "09:00:00",
            "close_time": "12:00:00",
        },
    )
    assert sched.status_code == 201, sched.text

    avail = await client.get(
        f"/api/v1/chambers/{chamber_id}/availability",
        params={"from": target_day.isoformat(), "to": target_day.isoformat()},
    )
    assert avail.status_code == 200
    chosen = avail.json()["days"][0]["slots"][0]

    booked = await client.post(
        "/api/v1/appointments",
        headers={
            "Authorization": f"Bearer {pat_token}",
            "Idempotency-Key": f"book-{uuid.uuid4()}",
        },
        json={
            "chamber_id": chamber_id,
            "slot_start": chosen["slot_start"],
            "slot_end": chosen["slot_end"],
            "reason": "Fever and sore throat",
        },
    )
    assert booked.status_code == 201, booked.text
    appt_id = str(booked.json()["id"])

    confirmed = await client.post(
        f"/api/v1/appointments/{appt_id}/confirm",
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert confirmed.status_code == 200
    return appt_id


async def test_consultation_versioned_prescription_and_pdf_flow(
    clinical_app: object,
) -> None:
    async with AsyncClient(
        transport=ASGITransport(app=clinical_app), base_url="http://test"
    ) as client:
        doc_token = await _register(
            client, role="DOCTOR", email="doc.rx@example.com", phone="+919111111101", name="Rao"
        )
        other_doc_token = await _register(
            client,
            role="DOCTOR",
            email="other.doc@example.com",
            phone="+919111111102",
            name="Other",
        )
        pat_token = await _register(
            client, role="PATIENT", email="pat.rx@example.com", phone="+919111111103", name="Asha"
        )
        other_pat_token = await _register(
            client,
            role="PATIENT",
            email="other.pat@example.com",
            phone="+919111111104",
            name="Kiran",
        )

        appt_id = await _create_confirmed_appointment(
            client, doc_token=doc_token, pat_token=pat_token
        )

        # Unrelated doctor cannot create consultation
        forbidden = await client.post(
            f"/api/v1/appointments/{appt_id}/consultation",
            headers={"Authorization": f"Bearer {other_doc_token}"},
            json={"chief_complaint": "Hijack attempt"},
        )
        assert forbidden.status_code == 403

        # Consulting doctor creates consultation + diagnosis
        created_consult = await client.post(
            f"/api/v1/appointments/{appt_id}/consultation",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "chief_complaint": "Acute pharyngitis for 3 days",
                "observations": "Mild tonsillar erythema",
                "follow_up_recommendation": "Return if fever persists after 48h",
                "follow_up_date": (datetime.now(UTC).date() + timedelta(days=3)).isoformat(),
                "diagnoses": [
                    {
                        "description": "Acute pharyngitis",
                        "icd10_code": "j02.9",
                        "diagnosis_type": "PRIMARY",
                    }
                ],
            },
        )
        assert created_consult.status_code == 201
        consult_id = created_consult.json()["id"]
        assert created_consult.json()["diagnoses"][0]["icd10_code"] == "J02.9"

        # Create draft prescription
        draft = await client.post(
            f"/api/v1/consultations/{consult_id}/prescriptions",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "items": [
                    {
                        "medicine_name": "Paracetamol",
                        "generic_name": "Acetaminophen",
                        "strength": "500mg",
                        "dosage_form": "Tablet",
                        "dosage": "1 tablet",
                        "frequency": "Every 8 hours",
                        "duration": "3 days",
                        "food_instruction": "AFTER_FOOD",
                    }
                ]
            },
        )
        assert draft.status_code == 201
        rx_id = draft.json()["id"]
        assert draft.json()["status"] == "DRAFT"

        # Patient cannot access DRAFT
        assert (
            await client.get(
                f"/api/v1/prescriptions/{rx_id}",
                headers={"Authorization": f"Bearer {pat_token}"},
            )
        ).status_code == 403

        # Issue -> freezes v1
        issued = await client.post(
            f"/api/v1/prescriptions/{rx_id}/issue",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert issued.status_code == 200
        assert issued.json()["status"] == "ISSUED"
        assert issued.json()["version"] == 1

        # In-place PUT overwrite after issue is forbidden (409 PRESCRIPTION_IMMUTABLE)
        overwrite = await client.put(
            f"/api/v1/prescriptions/{rx_id}",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "items": [
                    {
                        "medicine_name": "Tamper",
                        "dosage": "1",
                        "frequency": "OD",
                        "duration": "1d",
                    }
                ]
            },
        )
        assert overwrite.status_code == 409
        assert overwrite.json()["error"]["code"] == "PRESCRIPTION_IMMUTABLE"

        # Amend creates v2 while preserving v1 history
        amended = await client.post(
            f"/api/v1/prescriptions/{rx_id}/amend",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "reason": "Adjusted dosage to 650mg",
                "items": [
                    {
                        "medicine_name": "Paracetamol",
                        "strength": "650mg",
                        "dosage": "1 tablet",
                        "frequency": "SOS fever",
                        "duration": "3 days",
                        "food_instruction": "AFTER_FOOD",
                    }
                ],
            },
        )
        assert amended.status_code == 200
        assert amended.json()["status"] == "AMENDED"
        assert amended.json()["version"] == 2

        versions = await client.get(
            f"/api/v1/prescriptions/{rx_id}/versions",
            headers={"Authorization": f"Bearer {pat_token}"},
        )
        assert versions.status_code == 200
        assert [v["version"] for v in versions.json()] == [1, 2]
        assert versions.json()[0]["snapshot"]["items"][0]["strength"] == "500mg"
        assert versions.json()[1]["snapshot"]["items"][0]["strength"] == "650mg"

        # PDF export valid for owning patient; denied for other patient; verification honest
        pdf_resp = await client.get(
            f"/api/v1/prescriptions/{rx_id}/pdf",
            headers={"Authorization": f"Bearer {pat_token}"},
        )
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers["content-type"] == "application/pdf"
        assert pdf_resp.content.startswith(b"%PDF-1.4")
        assert b"%%EOF" in pdf_resp.content
        assert b"AMENDED PRESCRIPTION" in pdf_resp.content
        assert b"Profile status: UNVERIFIED" in pdf_resp.content
        assert b"VERIFIED DOCTOR" not in pdf_resp.content

        other_pdf = await client.get(
            f"/api/v1/prescriptions/{rx_id}/pdf",
            headers={"Authorization": f"Bearer {other_pat_token}"},
        )
        assert other_pdf.status_code == 403

    async with clinical_app.state.session_factory() as db:
        events = (await db.execute(select(NotificationOutbox.event_type))).scalars().all()
        assert "PrescriptionIssued" in events
        assert "PrescriptionAmended" in events
        actions = (await db.execute(select(AuditLog.action))).scalars().all()
        assert "PRESCRIPTION_PDF_DOWNLOADED" in actions
