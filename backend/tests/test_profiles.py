"""Phase 3 patient & doctor profile, private upload, and verification tests."""

import os
import uuid
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app
from app.modules.audit.models import AuditLog
from app.modules.doctors.models import Doctor
from app.modules.doctors.verification import ManualOffPlatformProvider

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for live DB/Redis profile tests.",
)

PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"


@pytest.fixture
async def profile_app(tmp_path: Path) -> AsyncIterator[object]:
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
        max_upload_mb=1,
        max_photo_upload_mb=1,
    )

    engine = create_async_engine(TEST_DATABASE_URL)
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "TRUNCATE TABLE audit_logs, doctor_verification_documents, "
                "doctor_qualifications, patient_emergency_contacts, patient_allergies, "
                "user_sessions, patients, doctors, stored_files, users "
                "RESTART IDENTITY CASCADE"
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
) -> tuple[str, str]:
    endpoint = f"/api/v1/auth/register/{role}"
    resp = await client.post(
        endpoint,
        json={
            "email": email,
            "phone": phone,
            "password": "Password123",
            "full_name": full_name,
        },
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    return body["access_token"], body["user"]["id"]


async def test_patient_profile_crud_location_and_ownership(profile_app: object) -> None:
    async with AsyncClient(
        transport=ASGITransport(app=profile_app), base_url="http://test"
    ) as client:
        token_a, _ = await _register(
            client, "patient", "pat_a@example.com", "+919100000001", "Patient A"
        )
        token_b, _ = await _register(
            client, "patient", "pat_b@example.com", "+919100000002", "Patient B"
        )
        token_doc, _ = await _register(
            client, "doctor", "doc_x@example.com", "+919100000003", "Dr. X"
        )

        # Role guard: doctor cannot access /patients/me
        assert (
            await client.get(
                "/api/v1/patients/me", headers={"Authorization": f"Bearer {token_doc}"}
            )
        ).status_code == 403

        # Update patient A profile and location
        upd = await client.put(
            "/api/v1/patients/me",
            headers={"Authorization": f"Bearer {token_a}"},
            json={
                "full_name": "Asha Verma",
                "date_of_birth": "1994-05-12",
                "gender": "Female",
                "blood_group": "O+",
                "address_line1": "42 MG Road",
                "city": "Bengaluru",
                "postal_code": "560001",
                "medical_history_summary": "Mild seasonal asthma",
            },
        )
        assert upd.status_code == 200
        assert upd.json()["city"] == "Bengaluru"

        loc = await client.put(
            "/api/v1/patients/me/location",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"lat": 12.9716, "lng": 77.5946},
        )
        assert loc.status_code == 200
        assert loc.json()["lat"] == pytest.approx(12.9716, abs=1e-4)

        # Invalid lat/lng -> 422
        bad_loc = await client.put(
            "/api/v1/patients/me/location",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"lat": 120.0, "lng": 77.0},
        )
        assert bad_loc.status_code == 422

        # Add allergy and emergency contact for Patient A
        allergy_resp = await client.post(
            "/api/v1/patients/me/allergies",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"allergen": "Penicillin", "reaction": "Rash", "severity": "SEVERE"},
        )
        assert allergy_resp.status_code == 201
        allergy_id = allergy_resp.json()["id"]

        contact_resp = await client.post(
            "/api/v1/patients/me/emergency-contacts",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"name": "Rohan Verma", "relationship": "Brother", "phone": "+919100009999"},
        )
        assert contact_resp.status_code == 201
        contact_id = contact_resp.json()["id"]

        # Ownership check: Patient B cannot edit or delete Patient A's allergy or contact
        assert (
            await client.put(
                f"/api/v1/patients/me/allergies/{allergy_id}",
                headers={"Authorization": f"Bearer {token_b}"},
                json={"allergen": "Tampered", "severity": "MILD"},
            )
        ).status_code == 404
        assert (
            await client.delete(
                f"/api/v1/patients/me/emergency-contacts/{contact_id}",
                headers={"Authorization": f"Bearer {token_b}"},
            )
        ).status_code == 404

        # Patient A reads full profile including PostGIS coordinates, allergies, contacts
        me = await client.get(
            "/api/v1/patients/me", headers={"Authorization": f"Bearer {token_a}"}
        )
        assert me.status_code == 200
        data = me.json()
        assert data["lat"] == pytest.approx(12.9716, abs=1e-4)
        assert data["lng"] == pytest.approx(77.5946, abs=1e-4)
        assert len(data["allergies"]) == 1
        assert len(data["emergency_contacts"]) == 1

        # Soft delete works for Patient A
        assert (
            await client.delete(
                f"/api/v1/patients/me/allergies/{allergy_id}",
                headers={"Authorization": f"Bearer {token_a}"},
            )
        ).status_code == 204
        assert (
            await client.get(
                "/api/v1/patients/me/allergies",
                headers={"Authorization": f"Bearer {token_a}"},
            )
        ).json() == []


async def test_doctor_upload_validation_public_privacy_and_cli_verification(
    profile_app: object,
) -> None:
    async with AsyncClient(
        transport=ASGITransport(app=profile_app), base_url="http://test"
    ) as client:
        doc_token, _ = await _register(
            client, "doctor", "dr.meera@example.com", "+919200000001", "Dr. Meera Nair"
        )
        other_doc_token, _ = await _register(
            client, "doctor", "dr.other@example.com", "+919200000002", "Dr. Other"
        )
        pat_token, _ = await _register(
            client, "patient", "pat_view@example.com", "+919200000003", "Viewer"
        )

        # Patient cannot access /doctors/me
        assert (
            await client.get(
                "/api/v1/doctors/me", headers={"Authorization": f"Bearer {pat_token}"}
            )
        ).status_code == 403

        # Spoofed extension: .pdf containing PNG bytes -> 415
        spoofed = await client.post(
            "/api/v1/doctors/me/documents",
            headers={"Authorization": f"Bearer {doc_token}"},
            data={"document_type": "MEDICAL_REGISTRATION"},
            files={"file": ("license.pdf", PNG_BYTES, "application/pdf")},
        )
        assert spoofed.status_code == 415
        assert spoofed.json()["error"]["code"] == "SPOOFED_FILE_EXTENSION"

        # Disallowed executable/text content -> 415
        bad_type = await client.post(
            "/api/v1/doctors/me/documents",
            headers={"Authorization": f"Bearer {doc_token}"},
            data={"document_type": "GOVT_ID"},
            files={"file": ("script.sh", b"#!/bin/sh\nrm -rf /", "text/plain")},
        )
        assert bad_type.status_code == 415

        # PDF not allowed on photo endpoint -> 415
        pdf_photo = await client.post(
            "/api/v1/doctors/me/photo",
            headers={"Authorization": f"Bearer {doc_token}"},
            files={"file": ("photo.pdf", PDF_BYTES, "application/pdf")},
        )
        assert pdf_photo.status_code == 415

        # Oversized (> 1 MB in test settings) -> 413
        oversized = await client.post(
            "/api/v1/doctors/me/documents",
            headers={"Authorization": f"Bearer {doc_token}"},
            data={"document_type": "MEDICAL_REGISTRATION"},
            files={"file": ("big.pdf", PDF_BYTES + (b"0" * (1024 * 1024 + 64)), "application/pdf")},
        )
        assert oversized.status_code == 413
        assert oversized.json()["error"]["code"] == "FILE_TOO_LARGE"

        # Submit verification before filling profile or uploading doc -> 400 INCOMPLETE_PROFILE
        incomplete = await client.post(
            "/api/v1/doctors/me/submit-verification",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert incomplete.status_code == 400
        assert incomplete.json()["error"]["code"] == "INCOMPLETE_PROFILE"

        # Update doctor profile & add qualification
        upd = await client.put(
            "/api/v1/doctors/me",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "full_name": "Dr. Meera Nair",
                "specialization": "General Medicine",
                "registration_number": "KMC-998877",
                "registration_council": "Karnataka Medical Council",
                "experience_years": 9,
                "bio": "Local family physician.",
            },
        )
        assert upd.status_code == 200
        doctor_id = upd.json()["id"]

        qual = await client.post(
            "/api/v1/doctors/me/qualifications",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={"degree": "MBBS", "institution": "BMCRI", "completion_year": 2015},
        )
        assert qual.status_code == 201

        # Upload valid JPEG photo & valid PDF verification document
        photo_resp = await client.post(
            "/api/v1/doctors/me/photo",
            headers={"Authorization": f"Bearer {doc_token}"},
            files={"file": ("avatar.jpg", JPEG_BYTES, "image/jpeg")},
        )
        assert photo_resp.status_code == 200
        assert photo_resp.json()["photo_url"] == f"/api/v1/doctors/{doctor_id}/photo"

        doc_resp = await client.post(
            "/api/v1/doctors/me/documents",
            headers={"Authorization": f"Bearer {doc_token}"},
            data={"document_type": "MEDICAL_REGISTRATION"},
            files={"file": ("kmc_cert.pdf", PDF_BYTES, "application/pdf")},
        )
        assert doc_resp.status_code == 201
        ver_doc_id = doc_resp.json()["id"]

        # Private document downloadable only by owning doctor
        dl_owner = await client.get(
            f"/api/v1/doctors/me/documents/{ver_doc_id}/download",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert dl_owner.status_code == 200
        assert dl_owner.content == PDF_BYTES

        assert (
            await client.get(
                f"/api/v1/doctors/me/documents/{ver_doc_id}/download",
                headers={"Authorization": f"Bearer {other_doc_token}"},
            )
        ).status_code == 404
        assert (
            await client.get(
                f"/api/v1/doctors/me/documents/{ver_doc_id}/download",
                headers={"Authorization": f"Bearer {pat_token}"},
            )
        ).status_code == 403

        # Submit for verification -> PENDING
        sub_resp = await client.post(
            "/api/v1/doctors/me/submit-verification",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert sub_resp.status_code == 200
        assert sub_resp.json()["verification_status"] == "PENDING"
        assert sub_resp.json()["is_verified"] is False

        # Public profile returns NO private fields and NEVER claims verified while PENDING
        pub_before = await client.get(f"/api/v1/doctors/{doctor_id}")
        assert pub_before.status_code == 200
        pub_json = pub_before.json()
        assert pub_json["is_verified"] is False
        assert pub_json["verification_status"] == "PENDING"
        for forbidden_field in (
            "email",
            "phone",
            "user_id",
            "registration_number",
            "verification_notes",
            "verification_documents",
        ):
            assert forbidden_field not in pub_json

        # Public photo endpoint streams image bytes
        pub_photo = await client.get(pub_json["photo_url"])
        assert pub_photo.status_code == 200
        assert pub_photo.content == JPEG_BYTES

        # Off-platform CLI verification flow: reject -> REJECTED, then approve -> VERIFIED
        async with profile_app.state.session_factory() as db:
            doc_row = (
                await db.execute(select(Doctor).where(Doctor.id == uuid.UUID(doctor_id)))
            ).scalar_one()
            provider = ManualOffPlatformProvider()
            await provider.reject(
                db,
                doctor=doc_row,
                notes="Certificate scan blurry",
                actor_label="cli:verify-doctor",
            )

        pub_rejected = await client.get(f"/api/v1/doctors/{doctor_id}")
        assert pub_rejected.json()["verification_status"] == "REJECTED"
        assert pub_rejected.json()["is_verified"] is False

        async with profile_app.state.session_factory() as db:
            doc_row = (
                await db.execute(select(Doctor).where(Doctor.id == uuid.UUID(doctor_id)))
            ).scalar_one()
            provider = ManualOffPlatformProvider()
            await provider.approve(
                db,
                doctor=doc_row,
                notes="Verified against KMC registry",
                actor_label="cli:verify-doctor",
            )

        pub_verified = await client.get(f"/api/v1/doctors/{doctor_id}")
        assert pub_verified.json()["verification_status"] == "VERIFIED"
        assert pub_verified.json()["is_verified"] is True

    async with profile_app.state.session_factory() as db:
        actions = (await db.execute(select(AuditLog.action))).scalars().all()
        assert "DOCTOR_VERIFICATION_SUBMITTED" in actions
        assert "DOCTOR_VERIFICATION_REJECTED" in actions
        assert "DOCTOR_VERIFICATION_APPROVED" in actions
