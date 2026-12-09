"""Phase 2 authentication & two-role authorization tests against real PostgreSQL + Redis."""

import os
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import APIRouter, Depends
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.core.deps import require_role
from app.core.security import UserRole, hash_token
from app.main import create_app
from app.modules.audit.models import AuditLog
from app.modules.auth.models import (
    EmailVerificationToken,
    PasswordResetToken,
    User,
    UserSession,
)
from app.modules.chambers.models import Chamber
from app.modules.doctors.models import Doctor

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for live DB/Redis auth tests.",
)


class _RecordingDispatcher:
    def __init__(self) -> None:
        self.verifications: list[tuple[str, str]] = []
        self.resets: list[tuple[str, str]] = []

    async def send_email_verification(self, *, email: str, token: str) -> None:
        self.verifications.append((email, token))

    async def send_password_reset(self, *, email: str, token: str) -> None:
        self.resets.append((email, token))


@pytest.fixture
async def auth_app() -> AsyncIterator[tuple[object, _RecordingDispatcher]]:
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
        jwt_algorithm="HS256",
        access_token_expire_minutes=15,
        refresh_token_expire_days=30,
        cookie_secure=False,
    )

    # Clean DB tables and Redis test DB before each test
    engine = create_async_engine(TEST_DATABASE_URL)
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "TRUNCATE TABLE audit_logs, password_reset_tokens, "
                "email_verification_tokens, user_sessions, patients, doctors, users "
                "RESTART IDENTITY CASCADE"
            )
        )
    await engine.dispose()

    redis_clean = Redis.from_url(TEST_REDIS_URL)
    await redis_clean.flushdb()
    await redis_clean.aclose()

    app = create_app(settings)

    # Probe routes to verify require_role(PATIENT) and require_role(DOCTOR)
    probe_router = APIRouter(prefix="/api/v1/_test")

    @probe_router.get("/patient-only")
    async def patient_only(user: User = Depends(require_role(UserRole.PATIENT))) -> dict[str, str]:
        return {"role": user.role}

    @probe_router.get("/doctor-only")
    async def doctor_only(user: User = Depends(require_role(UserRole.DOCTOR))) -> dict[str, str]:
        return {"role": user.role}

    app.include_router(probe_router)

    dispatcher = _RecordingDispatcher()
    async with app.router.lifespan_context(app):
        app.state.auth_token_dispatcher = dispatcher
        yield app, dispatcher


async def test_register_patient_and_doctor_and_duplicate_constraints(
    auth_app: tuple[object, _RecordingDispatcher],
) -> None:
    app, dispatcher = auth_app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Register Patient
        p_resp = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "PatientOne@Example.com",
                "phone": "+91 98765-43210",
                "password": "Password123",
                "full_name": "Asha Verma",
            },
        )
        assert p_resp.status_code == 201
        p_data = p_resp.json()
        assert p_data["user"]["email"] == "patientone@example.com"
        assert p_data["user"]["phone"] == "+919876543210"
        assert p_data["user"]["role"] == "PATIENT"
        assert "locdoct_refresh_token" in p_resp.cookies

        # Duplicate email (different casing) -> 409
        dup_email = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "PATIENTONE@example.com",
                "phone": "+919999900000",
                "password": "Password123",
                "full_name": "Another Name",
            },
        )
        assert dup_email.status_code == 409
        assert dup_email.json()["error"]["code"] == "EMAIL_OR_PHONE_EXISTS"

        # Duplicate phone -> 409
        dup_phone = await client.post(
            "/api/v1/auth/register/doctor",
            json={
                "email": "doc1@example.com",
                "phone": "+919876543210",
                "password": "Password123",
                "full_name": "Dr. Kabir",
            },
        )
        assert dup_phone.status_code == 409

        # Validation failure -> 422
        bad_pw = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "bad@example.com",
                "phone": "123",
                "password": "weak",
                "full_name": "X",
            },
        )
        assert bad_pw.status_code == 422
        assert bad_pw.json()["error"]["code"] == "VALIDATION_ERROR"

        # Register Doctor -> creates Doctor profile with PENDING verification_status
        d_resp = await client.post(
            "/api/v1/auth/register/doctor",
            json={
                "email": "doctorone@example.com",
                "phone": "+919811122233",
                "password": "DoctorPass1",
                "full_name": "Dr. Meera Nair",
            },
        )
        assert d_resp.status_code == 201
        assert d_resp.json()["user"]["role"] == "DOCTOR"
        doc_user_id = uuid.UUID(d_resp.json()["user"]["id"])

    assert len(dispatcher.verifications) == 2

    async with app.state.session_factory() as db:
        doctor = (
            await db.execute(select(Doctor).where(Doctor.user_id == doc_user_id))
        ).scalar_one()
        assert doctor.verification_status == "PENDING"

    # Register Doctor with optional practice & clinic details -> auto-creates Doctor + Chamber
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        d2_resp = await client.post(
            "/api/v1/auth/register/doctor",
            json={
                "email": "doctortwo@example.com",
                "phone": "+919811122244",
                "password": "DoctorPass1",
                "full_name": "Dr. Rohan Kulkarni",
                "specialization": "Cardiology",
                "registration_number": "KMC-98765",
                "clinic_name": "Kulkarni Heart Clinic",
                "clinic_address": "12 MG Road, Indiranagar",
                "clinic_city": "Bengaluru",
                "clinic_postal_code": "560038",
            },
        )
        assert d2_resp.status_code == 201
        d2_user_id = uuid.UUID(d2_resp.json()["user"]["id"])

    async with app.state.session_factory() as db:
        doc2 = (
            await db.execute(select(Doctor).where(Doctor.user_id == d2_user_id))
        ).scalar_one()
        assert doc2.specialization == "Cardiology"
        assert doc2.registration_number == "KMC-98765"
        chamber = (
            await db.execute(select(Chamber).where(Chamber.doctor_id == doc2.id))
        ).scalar_one()
        assert chamber.name == "Kulkarni Heart Clinic"
        assert chamber.postal_code == "560038"


async def test_login_jwt_validation_and_role_guards(
    auth_app: tuple[object, _RecordingDispatcher],
) -> None:
    app, _ = auth_app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        reg_p = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "p@example.com",
                "phone": "+919000000001",
                "password": "Password123",
                "full_name": "Patient One",
            },
        )
        patient_token = reg_p.json()["access_token"]

        reg_d = await client.post(
            "/api/v1/auth/register/doctor",
            json={
                "email": "d@example.com",
                "phone": "+919000000002",
                "password": "Password123",
                "full_name": "Dr. One",
            },
        )
        doctor_token = reg_d.json()["access_token"]

        # Patient on doctor endpoint -> 403; Doctor on patient endpoint -> 403
        assert (
            await client.get(
                "/api/v1/_test/patient-only",
                headers={"Authorization": f"Bearer {patient_token}"},
            )
        ).status_code == 200
        assert (
            await client.get(
                "/api/v1/_test/doctor-only",
                headers={"Authorization": f"Bearer {patient_token}"},
            )
        ).status_code == 403
        assert (
            await client.get(
                "/api/v1/_test/doctor-only",
                headers={"Authorization": f"Bearer {doctor_token}"},
            )
        ).status_code == 200
        assert (
            await client.get(
                "/api/v1/_test/patient-only",
                headers={"Authorization": f"Bearer {doctor_token}"},
            )
        ).status_code == 403

        # Tampered / invalid JWT -> 401
        assert (
            await client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {patient_token}tampered"},
            )
        ).status_code == 401

        # Expired JWT -> 401
        expired_jwt = jwt.encode(
            {
                "sub": reg_p.json()["user"]["id"],
                "role": "PATIENT",
                "sid": str(uuid.uuid4()),
                "type": "access",
                "exp": int((datetime.now(UTC) - timedelta(minutes=5)).timestamp()),
            },
            app.state.settings.jwt_secret_key,
            algorithm="HS256",
        )
        assert (
            await client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {expired_jwt}"},
            )
        ).status_code == 401

        # Wrong password & unknown email -> uniform 401
        wrong_pw = await client.post(
            "/api/v1/auth/login",
            json={"email": "p@example.com", "password": "WrongPassword1"},
        )
        unknown = await client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@example.com", "password": "WrongPassword1"},
        )
        assert wrong_pw.status_code == 401
        assert unknown.status_code == 401
        assert wrong_pw.json()["error"]["code"] == unknown.json()["error"]["code"]

        # Inactive user -> 401
        async with app.state.session_factory() as db:
            user = (
                await db.execute(select(User).where(User.email == "p@example.com"))
            ).scalar_one()
            user.is_active = False
            await db.commit()

        inactive_login = await client.post(
            "/api/v1/auth/login",
            json={"email": "p@example.com", "password": "Password123"},
        )
        assert inactive_login.status_code == 401
        assert (
            await client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {patient_token}"},
            )
        ).status_code == 401


async def test_refresh_rotation_reuse_detection_and_logout(
    auth_app: tuple[object, _RecordingDispatcher],
) -> None:
    app, _ = auth_app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        reg = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "rot@example.com",
                "phone": "+919000000010",
                "password": "Password123",
                "full_name": "Rotate User",
            },
        )
        cookie1 = reg.cookies["locdoct_refresh_token"]

        # Missing CSRF header rejected
        no_csrf = await client.post("/api/v1/auth/refresh")
        assert no_csrf.status_code == 401
        assert no_csrf.json()["error"]["code"] == "CSRF_HEADER_REQUIRED"

        # Valid refresh rotates cookie
        ref1 = await client.post(
            "/api/v1/auth/refresh",
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        assert ref1.status_code == 200
        cookie2 = ref1.cookies["locdoct_refresh_token"]
        access2 = ref1.json()["access_token"]
        assert cookie2 != cookie1

        # Reuse of old cookie1 -> 401 TOKEN_REUSE_DETECTED + revokes entire family
        client.cookies.set("locdoct_refresh_token", cookie1)
        reused = await client.post(
            "/api/v1/auth/refresh",
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        assert reused.status_code == 401
        assert reused.json()["error"]["code"] == "TOKEN_REUSE_DETECTED"

        client.cookies.set("locdoct_refresh_token", cookie2)
        after_reuse = await client.post(
            "/api/v1/auth/refresh",
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        assert after_reuse.status_code == 401

        # Access token from family is also rejected because session was revoked
        assert (
            await client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {access2}"},
            )
        ).status_code == 401

        # Login again -> logout revokes session
        login_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "rot@example.com", "password": "Password123"},
        )
        assert login_resp.status_code == 200
        access3 = login_resp.json()["access_token"]
        logout_resp = await client.post(
            "/api/v1/auth/logout",
            headers={
                "Authorization": f"Bearer {access3}",
                "X-Requested-With": "XMLHttpRequest",
            },
        )
        assert logout_resp.status_code == 204
        assert (
            await client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {access3}"},
            )
        ).status_code == 401


async def test_forgot_reset_password_and_email_verification(
    auth_app: tuple[object, _RecordingDispatcher],
) -> None:
    app, dispatcher = auth_app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        reg = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "resetme@example.com",
                "phone": "+919000000020",
                "password": "OldPassword1",
                "full_name": "Reset User",
            },
        )
        access1 = reg.json()["access_token"]
        verify_token = dispatcher.verifications[-1][1]

        # Email verification works once
        v1 = await client.post("/api/v1/auth/verify-email", json={"token": verify_token})
        assert v1.status_code == 200
        v2 = await client.post("/api/v1/auth/verify-email", json={"token": verify_token})
        assert v2.status_code == 400

        me_resp = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {access1}"},
        )
        assert me_resp.json()["email_verified_at"] is not None

        # Forgot-password returns identical response for real and non-existent emails
        fp_real = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "resetme@example.com"},
        )
        fp_missing = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "doesnotexist@example.com"},
        )
        assert fp_real.status_code == 202
        assert fp_missing.status_code == 202
        assert fp_real.json() == fp_missing.json()
        assert len(dispatcher.resets) == 1
        reset_token = dispatcher.resets[0][1]

        # Reset password works once and revokes existing sessions
        rp1 = await client.post(
            "/api/v1/auth/reset-password",
            json={"token": reset_token, "new_password": "NewPassword2"},
        )
        assert rp1.status_code == 200

        rp2 = await client.post(
            "/api/v1/auth/reset-password",
            json={"token": reset_token, "new_password": "NewPassword3"},
        )
        assert rp2.status_code == 400

        # Old access token was revoked on password reset
        assert (
            await client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {access1}"},
            )
        ).status_code == 401

        # Can login with new password, not old
        assert (
            await client.post(
                "/api/v1/auth/login",
                json={"email": "resetme@example.com", "password": "OldPassword1"},
            )
        ).status_code == 401
        assert (
            await client.post(
                "/api/v1/auth/login",
                json={"email": "resetme@example.com", "password": "NewPassword2"},
            )
        ).status_code == 200

        # Expired reset token fails
        await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "resetme@example.com"},
        )
        expired_raw = dispatcher.resets[-1][1]
        async with app.state.session_factory() as db:
            row = (
                await db.execute(
                    select(PasswordResetToken).where(
                        PasswordResetToken.token_hash == hash_token(expired_raw)
                    )
                )
            ).scalar_one()
            row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
            await db.commit()

        assert (
            await client.post(
                "/api/v1/auth/reset-password",
                json={"token": expired_raw, "new_password": "AnotherPass9"},
            )
        ).status_code == 400


async def test_rate_limit_lockout_and_audit_logs(
    auth_app: tuple[object, _RecordingDispatcher],
) -> None:
    app, _ = auth_app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "lock@example.com",
                "phone": "+919000000030",
                "password": "Password123",
                "full_name": "Lock User",
            },
        )

        # 5 failed logins trigger 423 ACCOUNT_LOCKED on the 6th attempt
        for _ in range(5):
            r = await client.post(
                "/api/v1/auth/login",
                json={"email": "lock@example.com", "password": "WrongPassword1"},
            )
            assert r.status_code == 401

        locked_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "lock@example.com", "password": "Password123"},
        )
        assert locked_resp.status_code == 423
        assert locked_resp.json()["error"]["code"] == "ACCOUNT_LOCKED"

        # Exceeding forgot-password rate limit (5/300s) returns 429
        for _ in range(5):
            resp = await client.post(
                "/api/v1/auth/forgot-password",
                json={"email": "nobody@example.com"},
            )
            assert resp.status_code == 202
        limited = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "nobody@example.com"},
        )
        assert limited.status_code == 429
        assert limited.json()["error"]["code"] == "RATE_LIMITED"

    async with app.state.session_factory() as db:
        actions = (await db.execute(select(AuditLog.action))).scalars().all()
        assert "AUTH_REGISTER_SUCCESS" in actions
        assert "AUTH_LOGIN_FAILURE" in actions
        sessions = (await db.execute(select(UserSession))).scalars().all()
        assert len(sessions) >= 1
        tokens = (await db.execute(select(EmailVerificationToken))).scalars().all()
        assert len(tokens) == 1


async def test_neon_auth_exchange_provisions_and_authenticates_user(
    auth_app: tuple[object, _RecordingDispatcher],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.security import NeonAuthClaims

    app, _ = auth_app
    monkeypatch.setattr(
        "app.modules.auth.service.verify_neon_auth_token",
        lambda _token, _settings: NeonAuthClaims(
            sub="neon-sub-1",
            email="neon.patient@example.com",
            email_verified=True,
            name="Neon Exchange Patient",
        ),
    )

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # First sign-in without onboarding details returns 400
        missing = await client.post(
            "/api/v1/auth/neon/exchange",
            json={"neon_token": "x" * 24},
        )
        assert missing.status_code == 400
        assert missing.json()["error"]["code"] == "NEON_ONBOARDING_DETAILS_REQUIRED"

        # Provision PATIENT profile via Neon Auth exchange
        created = await client.post(
            "/api/v1/auth/neon/exchange",
            json={
                "neon_token": "x" * 24,
                "role": "PATIENT",
                "phone": "+919000000088",
                "full_name": "Neon Exchange Patient",
            },
        )
        assert created.status_code == 200
        body = created.json()
        assert body["user"]["email"] == "neon.patient@example.com"
        assert body["user"]["role"] == "PATIENT"
        assert body["user"]["email_verified_at"] is not None

        # Subsequent sign-in matches existing user without needing role/phone again
        signed_in = await client.post(
            "/api/v1/auth/neon/exchange",
            json={"neon_token": "x" * 24},
        )
        assert signed_in.status_code == 200
        assert signed_in.json()["user"]["id"] == body["user"]["id"]

        me_resp = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {signed_in.json()['access_token']}"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == "neon.patient@example.com"
