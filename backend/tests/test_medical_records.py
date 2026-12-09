"""Phase 7 medical records, relationship policy, private download, and access log tests."""

import os
from collections.abc import AsyncIterator
from datetime import date, timedelta
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app
from app.modules.medical_records.models import MedicalRecordAccessLog

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for Phase 7 tests.",
)


@pytest.fixture
async def records_app(tmp_path: Path) -> AsyncIterator[object]:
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
                "TRUNCATE TABLE medical_record_access_logs, medical_files, medical_records, "
                "notifications, notification_outbox, idempotency_keys, "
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


async def _reg(client: AsyncClient, *, role: str, email: str, phone: str, name: str) -> str:
    url = "/api/v1/auth/register/doctor" if role == "DOCTOR" else "/api/v1/auth/register/patient"
    resp = await client.post(
        url,
        json={"email": email, "phone": phone, "password": "Password123", "full_name": name},
    )
    assert resp.status_code == 201
    return str(resp.json()["access_token"])


async def test_medical_records_authorization_matrix_and_access_logs(records_app: object) -> None:
    async with AsyncClient(
        transport=ASGITransport(app=records_app), base_url="http://test"
    ) as client:
        doc_related = await _reg(
            client, role="DOCTOR", email="rel.doc@example.com", phone="+919222222201", name="Rel"
        )
        doc_unrelated = await _reg(
            client,
            role="DOCTOR",
            email="unrel.doc@example.com",
            phone="+919222222202",
            name="Unrel",
        )
        pat_owner = await _reg(
            client, role="PATIENT", email="own.pat@example.com", phone="+919222222203", name="Owner"
        )
        pat_other = await _reg(
            client,
            role="PATIENT",
            email="other.pat2@example.com",
            phone="+919222222204",
            name="Other",
        )

        # Build relationship between pat_owner and doc_related via confirmed appointment
        chamber = await client.post(
            "/api/v1/chambers",
            headers={"Authorization": f"Bearer {doc_related}"},
            json={
                "name": "Clinic One",
                "address_line1": "1 Main Rd",
                "city": "Delhi",
                "postal_code": "110001",
                "lat": 28.6139,
                "lng": 77.2090,
                "phone": "+919800000201",
                "consultation_fee": "500.00",
                "slot_duration_minutes": 30,
            },
        )
        assert chamber.status_code == 201, chamber.text
        chamber_id = chamber.json()["id"]
        day = date.today() + timedelta(days=2)
        sch = await client.post(
            f"/api/v1/chambers/{chamber_id}/schedules",
            headers={"Authorization": f"Bearer {doc_related}"},
            json={"weekday": day.weekday(), "open_time": "10:00:00", "close_time": "12:00:00"},
        )
        assert sch.status_code == 201, sch.text
        doc_profile = (
            await client.get(
                "/api/v1/doctors/me", headers={"Authorization": f"Bearer {doc_related}"}
            )
        ).json()
        doc_id = doc_profile["id"]
        avail = (
            await client.get(
                f"/api/v1/chambers/{chamber_id}/availability",
                params={"from": day.isoformat(), "to": day.isoformat()},
            )
        ).json()
        chosen = avail["days"][0]["slots"][0]
        appt = await client.post(
            "/api/v1/appointments",
            headers={"Authorization": f"Bearer {pat_owner}", "Idempotency-Key": "rec-book-1"},
            json={
                "chamber_id": chamber_id,
                "slot_start": chosen["slot_start"],
                "slot_end": chosen["slot_end"],
                "reason": "Lab review",
            },
        )
        assert appt.status_code == 201, appt.text
        await client.post(
            f"/api/v1/appointments/{appt.json()['id']}/confirm",
            headers={"Authorization": f"Bearer {doc_related}"},
        )

        # Patient creates private and shared records and uploads a PDF
        pub_rec = await client.post(
            "/api/v1/medical-records",
            headers={"Authorization": f"Bearer {pat_owner}"},
            json={"record_type": "LAB_REPORT", "title": "CBC Panel", "is_private": False},
        )
        assert pub_rec.status_code == 201
        pub_rec_id = pub_rec.json()["id"]
        patient_id = pub_rec.json()["patient_id"]

        priv_rec = await client.post(
            "/api/v1/medical-records",
            headers={"Authorization": f"Bearer {pat_owner}"},
            json={"record_type": "CLINICAL_NOTE", "title": "Personal Note", "is_private": True},
        )
        assert priv_rec.status_code == 201
        priv_rec_id = priv_rec.json()["id"]

        # Reject invalid magic bytes
        bad_upload = await client.post(
            f"/api/v1/medical-records/{pub_rec_id}/files",
            headers={"Authorization": f"Bearer {pat_owner}"},
            files={"file": ("../../etc/passwd.pdf", b"not-a-pdf", "application/pdf")},
        )
        assert bad_upload.status_code in (400, 415)

        good_upload = await client.post(
            f"/api/v1/medical-records/{pub_rec_id}/files",
            headers={"Authorization": f"Bearer {pat_owner}"},
            files={"file": ("../cbc_report.pdf", b"%PDF-1.4\nhello report", "application/pdf")},
        )
        assert good_upload.status_code == 201
        file_id = good_upload.json()["id"]
        assert good_upload.json()["original_filename"] == "cbc_report.pdf"

        # Anonymous, other patient, and unrelated doctor are all denied
        assert (await client.get(f"/api/v1/files/{file_id}/download")).status_code == 401
        assert (
            await client.get(
                f"/api/v1/files/{file_id}/download",
                headers={"Authorization": f"Bearer {pat_other}"},
            )
        ).status_code == 403
        assert (
            await client.get(
                f"/api/v1/doctor/patients/{patient_id}/summary",
                headers={"Authorization": f"Bearer {doc_unrelated}"},
            )
        ).status_code == 403
        assert (
            await client.get(
                f"/api/v1/files/{file_id}/download",
                headers={"Authorization": f"Bearer {doc_unrelated}"},
            )
        ).status_code == 403

        # Related doctor sees non-private record, CANNOT see private record yet
        summary = await client.get(
            f"/api/v1/doctor/patients/{patient_id}/summary",
            headers={"Authorization": f"Bearer {doc_related}"},
        )
        assert summary.status_code == 200
        visible_ids = [r["id"] for r in summary.json()["accessible_records"]]
        assert pub_rec_id in visible_ids
        assert priv_rec_id not in visible_ids

        # Related doctor downloads file cleanly
        dl = await client.get(
            f"/api/v1/files/{file_id}/download",
            headers={"Authorization": f"Bearer {doc_related}"},
        )
        assert dl.status_code == 200
        assert dl.content.startswith(b"%PDF-1.4")

        # Sharing private record with doc_id exposes it to related doctor
        shared = await client.patch(
            f"/api/v1/medical-records/{priv_rec_id}/sharing",
            headers={"Authorization": f"Bearer {pat_owner}"},
            json={"is_private": True, "shared_with_doctor_ids": [doc_id]},
        )
        assert shared.status_code == 200
        doc_records = await client.get(
            f"/api/v1/doctor/patients/{patient_id}/records",
            headers={"Authorization": f"Bearer {doc_related}"},
        )
        assert doc_records.status_code == 200
        assert priv_rec_id in [r["id"] for r in doc_records.json()]

        # Patient access logs record UPLOAD, VIEW, DOWNLOAD
        logs = await client.get(
            "/api/v1/medical-records/access-logs",
            headers={"Authorization": f"Bearer {pat_owner}"},
        )
        assert logs.status_code == 200
        actions = {row["action"] for row in logs.json()}
        assert {"UPLOAD", "VIEW", "DOWNLOAD"}.issubset(actions)

        # Soft delete removes from listing
        deleted = await client.delete(
            f"/api/v1/medical-records/{priv_rec_id}",
            headers={"Authorization": f"Bearer {pat_owner}"},
        )
        assert deleted.status_code == 204

    async with records_app.state.session_factory() as db:
        db_actions = (await db.execute(select(MedicalRecordAccessLog.action))).scalars().all()
        assert "DELETE" in db_actions
        assert "DOWNLOAD" in db_actions
