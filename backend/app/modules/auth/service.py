"""Authentication, session rotation, verification, and password reset business logic."""

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Protocol

from redis.asyncio import Redis
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import BadRequestError, ConflictError, UnauthorizedError
from app.core.rate_limit import (
    check_login_lockout,
    clear_failed_logins,
    record_failed_login,
)
from app.core.security import (
    UserRole,
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    password_needs_rehash,
    verify_neon_auth_token,
    verify_password,
)
from app.db.types import point_geog
from app.modules.audit.service import record_audit_log
from app.modules.auth.models import (
    EmailVerificationToken,
    PasswordResetToken,
    User,
    UserSession,
)
from app.modules.auth.schemas import (
    DoctorRegisterRequest,
    LoginRequest,
    NeonExchangeRequest,
    RegisterRequest,
)
from app.modules.chambers.models import Chamber
from app.modules.doctors.models import Doctor
from app.modules.patients.models import Patient

logger = logging.getLogger(__name__)

# Pre-computed Argon2id dummy hash used to equalize timing when email is absent.
_DUMMY_ARGON2_HASH = hash_password("DummyTimingEqualizer#2026")


class AuthTokenDispatcher(Protocol):
    """Abstraction for delivering verification and password-reset tokens (SMTP in Phase 9)."""

    async def send_email_verification(self, *, email: str, token: str) -> None: ...

    async def send_password_reset(self, *, email: str, token: str) -> None: ...


class LoggingTokenDispatcher:
    """Default Phase 2 dispatcher logging delivery metadata without leaking tokens in prod."""

    async def send_email_verification(self, *, email: str, token: str) -> None:
        logger.info("Email verification token issued for %s (token_len=%d)", email, len(token))

    async def send_password_reset(self, *, email: str, token: str) -> None:
        logger.info("Password reset token issued for %s (token_len=%d)", email, len(token))


@dataclass(frozen=True)
class AuthResult:
    """Internal result carrying user, minted access JWT, and raw refresh token for cookie."""

    user: User
    access_token: str
    refresh_token: str
    expires_in: int


def _utcnow() -> datetime:
    return datetime.now(UTC)


async def _create_session_and_tokens(
    db: AsyncSession,
    *,
    user: User,
    settings: Settings,
    ip_address: str | None,
    user_agent: str | None,
    family_id: uuid.UUID | None = None,
) -> AuthResult:
    now = _utcnow()
    raw_refresh = generate_opaque_token()
    session = UserSession(
        id=uuid.uuid4(),
        user_id=user.id,
        family_id=family_id or uuid.uuid4(),
        refresh_token_hash=hash_token(raw_refresh),
        user_agent=user_agent,
        ip_address=ip_address,
        expires_at=now + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(session)
    await db.flush()

    access_token = create_access_token(
        user_id=user.id,
        role=UserRole(user.role),
        session_id=session.id,
        settings=settings,
    )
    return AuthResult(
        user=user,
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=settings.access_token_expire_minutes * 60,
    )


async def _issue_email_verification_token(
    db: AsyncSession,
    *,
    user: User,
    settings: Settings,
    dispatcher: AuthTokenDispatcher,
) -> None:
    raw_token = generate_opaque_token(32)
    record = EmailVerificationToken(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=_utcnow() + timedelta(hours=settings.email_verification_expire_hours),
    )
    db.add(record)
    await db.flush()
    await dispatcher.send_email_verification(email=user.email, token=raw_token)


async def _create_role_profile(
    db: AsyncSession,
    *,
    user: User,
    full_name: str,
    doctor_details: DoctorRegisterRequest | None = None,
) -> None:
    if user.role == UserRole.PATIENT.value:
        db.add(Patient(user_id=user.id, full_name=full_name))
    else:
        spec = (
            doctor_details.specialization.strip()
            if doctor_details and doctor_details.specialization
            else ""
        )
        reg_no = (
            doctor_details.registration_number.strip()
            if doctor_details and doctor_details.registration_number
            else None
        )
        doctor = Doctor(
            user_id=user.id,
            full_name=full_name,
            specialization=spec,
            registration_number=reg_no or None,
            verification_status="PENDING",
        )
        db.add(doctor)
        await db.flush()
        if doctor_details and doctor_details.clinic_name and doctor_details.clinic_address:
            clinic_name = doctor_details.clinic_name.strip()
            clinic_addr = doctor_details.clinic_address.strip()
            if clinic_name and clinic_addr:
                if doctor_details.clinic_lat is not None and doctor_details.clinic_lng is not None:
                    has_coords = True
                    lat_val = float(doctor_details.clinic_lat)
                    lng_val = float(doctor_details.clinic_lng)
                else:
                    has_coords = False
                    lat_val = 0.0
                    lng_val = 0.0
                city_val = (
                    doctor_details.clinic_city.strip()
                    if doctor_details.clinic_city and doctor_details.clinic_city.strip()
                    else "Not specified"
                )
                postal_val = (
                    doctor_details.clinic_postal_code.strip()
                    if doctor_details.clinic_postal_code
                    and doctor_details.clinic_postal_code.strip()
                    else "000000"
                )
                db.add(
                    Chamber(
                        doctor_id=doctor.id,
                        name=clinic_name,
                        address_line1=clinic_addr,
                        formatted_address=(
                            doctor_details.clinic_formatted_address.strip()
                            if doctor_details.clinic_formatted_address
                            and doctor_details.clinic_formatted_address.strip()
                            else None
                        ),
                        locality=(
                            doctor_details.clinic_locality.strip()
                            if doctor_details.clinic_locality
                            and doctor_details.clinic_locality.strip()
                            else None
                        ),
                        city=city_val,
                        state=(
                            doctor_details.clinic_state.strip()
                            if doctor_details.clinic_state and doctor_details.clinic_state.strip()
                            else None
                        ),
                        postal_code=postal_val,
                        country=(
                            doctor_details.clinic_country.strip()
                            if doctor_details.clinic_country
                            and doctor_details.clinic_country.strip()
                            else None
                        ),
                        osm_place_id=(
                            doctor_details.clinic_osm_place_id.strip()
                            if doctor_details.clinic_osm_place_id
                            and doctor_details.clinic_osm_place_id.strip()
                            else None
                        ),
                        latitude_deg=Decimal(f"{lat_val:.6f}") if has_coords else None,
                        longitude_deg=Decimal(f"{lng_val:.6f}") if has_coords else None,
                        location=point_geog(lat_val, lng_val),
                        phone=user.phone,
                        consultation_fee=Decimal("500.00"),
                        currency="INR",
                        timezone="Asia/Kolkata",
                        slot_duration_minutes=15,
                        is_active=True,
                    )
                )


async def register_user(
    db: AsyncSession,
    *,
    payload: RegisterRequest,
    role: UserRole,
    settings: Settings,
    dispatcher: AuthTokenDispatcher,
    ip_address: str | None,
    user_agent: str | None,
) -> AuthResult:
    """Register a PATIENT or DOCTOR account with its 1:1 profile and initial session."""
    existing = (
        await db.execute(
            select(User.id).where(
                or_(User.email == payload.email, User.phone == payload.phone),
                User.deleted_at.is_(None),
            )
        )
    ).first()
    if existing is not None:
        raise ConflictError(
            code="EMAIL_OR_PHONE_EXISTS",
            message="An account with that email or phone number already exists.",
        )

    user = User(
        email=payload.email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        role=role.value,
        is_active=True,
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise ConflictError(
            code="EMAIL_OR_PHONE_EXISTS",
            message="An account with that email or phone number already exists.",
        ) from exc

    await _create_role_profile(
        db,
        user=user,
        full_name=payload.full_name,
        doctor_details=payload if isinstance(payload, DoctorRegisterRequest) else None,
    )

    auth_result = await _create_session_and_tokens(
        db,
        user=user,
        settings=settings,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    await _issue_email_verification_token(
        db, user=user, settings=settings, dispatcher=dispatcher
    )
    await record_audit_log(
        db,
        action="AUTH_REGISTER_SUCCESS",
        resource_type="user",
        actor_user_id=user.id,
        resource_id=user.id,
        metadata={"role": role.value},
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(user)
    return auth_result


async def authenticate_user(
    db: AsyncSession,
    *,
    payload: LoginRequest,
    settings: Settings,
    redis_client: Redis | None,
    ip_address: str | None,
    user_agent: str | None,
) -> AuthResult:
    """Authenticate by email + password with lockout protection and audit logging."""
    client_ip = ip_address or "unknown"
    await check_login_lockout(redis_client, email=payload.email, ip_address=client_ip)

    stmt = select(User).where(User.email == payload.email, User.deleted_at.is_(None))
    user = (await db.execute(stmt)).scalar_one_or_none()

    if user is None:
        # Equalize response timing to mitigate timing-based email enumeration.
        verify_password(payload.password, _DUMMY_ARGON2_HASH)
        locked = await record_failed_login(
            redis_client, email=payload.email, ip_address=client_ip
        )
        await record_audit_log(
            db,
            action="AUTH_LOGIN_FAILURE",
            resource_type="user",
            metadata={"reason": "invalid_credentials", "lockout_triggered": locked},
            ip_address=ip_address,
        )
        await db.commit()
        raise UnauthorizedError(
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )

    if not verify_password(payload.password, user.password_hash):
        locked = await record_failed_login(
            redis_client, email=payload.email, ip_address=client_ip
        )
        await record_audit_log(
            db,
            action="AUTH_LOGIN_FAILURE",
            resource_type="user",
            actor_user_id=user.id,
            resource_id=user.id,
            metadata={"reason": "wrong_password", "lockout_triggered": locked},
            ip_address=ip_address,
        )
        await db.commit()
        raise UnauthorizedError(
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )

    if not user.is_active:
        await record_audit_log(
            db,
            action="AUTH_LOGIN_FAILURE",
            resource_type="user",
            actor_user_id=user.id,
            resource_id=user.id,
            metadata={"reason": "inactive_user"},
            ip_address=ip_address,
        )
        await db.commit()
        raise UnauthorizedError(
            code="INACTIVE_USER",
            message="Your account is inactive.",
        )

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)

    await clear_failed_logins(redis_client, email=payload.email, ip_address=client_ip)
    auth_result = await _create_session_and_tokens(
        db,
        user=user,
        settings=settings,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    await record_audit_log(
        db,
        action="AUTH_LOGIN_SUCCESS",
        resource_type="user",
        actor_user_id=user.id,
        resource_id=user.id,
        ip_address=ip_address,
    )
    await db.commit()
    return auth_result


async def rotate_refresh_session(
    db: AsyncSession,
    *,
    raw_refresh_token: str | None,
    settings: Settings,
    ip_address: str | None,
    user_agent: str | None,
) -> AuthResult:
    """Rotate refresh token; revoke the entire session family if reuse is detected."""
    if not raw_refresh_token:
        raise UnauthorizedError(
            code="INVALID_SESSION",
            message="Refresh token is missing.",
        )

    token_digest = hash_token(raw_refresh_token)
    stmt = (
        select(UserSession, User)
        .join(User, User.id == UserSession.user_id)
        .where(UserSession.refresh_token_hash == token_digest)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise UnauthorizedError(
            code="INVALID_SESSION",
            message="Invalid refresh session.",
        )

    session, user = row
    now = _utcnow()

    if session.rotated_at is not None or session.revoked_at is not None:
        # Refresh token reuse detected -> revoke entire family immediately.
        await db.execute(
            update(UserSession)
            .where(
                UserSession.family_id == session.family_id,
                UserSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        await record_audit_log(
            db,
            action="AUTH_REFRESH_REUSE_DETECTED",
            resource_type="user_session",
            actor_user_id=user.id,
            resource_id=session.id,
            metadata={"family_id": str(session.family_id)},
            ip_address=ip_address,
        )
        await db.commit()
        raise UnauthorizedError(
            code="TOKEN_REUSE_DETECTED",
            message="Refresh token reuse detected. Session family has been revoked.",
        )

    if session.expires_at <= now or user.deleted_at is not None or not user.is_active:
        session.revoked_at = now
        await db.commit()
        raise UnauthorizedError(
            code="INVALID_SESSION",
            message="Refresh session has expired or user is inactive.",
        )

    session.rotated_at = now
    auth_result = await _create_session_and_tokens(
        db,
        user=user,
        settings=settings,
        ip_address=ip_address,
        user_agent=user_agent,
        family_id=session.family_id,
    )
    await db.commit()
    return auth_result


async def logout_current_session(
    db: AsyncSession,
    *,
    raw_refresh_token: str | None,
    session_id_from_jwt: uuid.UUID | None,
    actor_user_id: uuid.UUID | None,
    ip_address: str | None,
) -> None:
    """Revoke current session(s) identified by access JWT sid and/or refresh cookie."""
    now = _utcnow()
    sessions_to_revoke: list[UserSession] = []

    if session_id_from_jwt is not None:
        jwt_session = (
            await db.execute(select(UserSession).where(UserSession.id == session_id_from_jwt))
        ).scalar_one_or_none()
        if jwt_session is not None:
            sessions_to_revoke.append(jwt_session)

    if raw_refresh_token:
        cookie_session = (
            await db.execute(
                select(UserSession).where(
                    UserSession.refresh_token_hash == hash_token(raw_refresh_token)
                )
            )
        ).scalar_one_or_none()
        if cookie_session is not None and all(
            s.id != cookie_session.id for s in sessions_to_revoke
        ):
            sessions_to_revoke.append(cookie_session)

    if not sessions_to_revoke:
        raise UnauthorizedError(
            code="INVALID_SESSION",
            message="No active session found to log out.",
        )

    for target_session in sessions_to_revoke:
        if target_session.revoked_at is None:
            target_session.revoked_at = now

    primary = sessions_to_revoke[0]
    await record_audit_log(
        db,
        action="AUTH_LOGOUT",
        resource_type="user_session",
        actor_user_id=actor_user_id or primary.user_id,
        resource_id=primary.id,
        ip_address=ip_address,
    )
    await db.commit()


async def logout_all_sessions(
    db: AsyncSession,
    *,
    user: User,
    ip_address: str | None,
) -> None:
    """Revoke all active sessions belonging to the authenticated user."""
    now = _utcnow()
    await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await record_audit_log(
        db,
        action="AUTH_LOGOUT_ALL",
        resource_type="user",
        actor_user_id=user.id,
        resource_id=user.id,
        ip_address=ip_address,
    )
    await db.commit()


async def request_password_reset(
    db: AsyncSession,
    *,
    email: str,
    settings: Settings,
    dispatcher: AuthTokenDispatcher,
    ip_address: str | None,
) -> None:
    """Create a single-use password reset token if active user exists (never enumerates)."""
    user = (
        await db.execute(
            select(User).where(
                User.email == email,
                User.deleted_at.is_(None),
                User.is_active.is_(True),
            )
        )
    ).scalar_one_or_none()

    if user is None:
        return

    raw_token = generate_opaque_token(32)
    record = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=_utcnow() + timedelta(minutes=settings.password_reset_expire_minutes),
    )
    db.add(record)
    await record_audit_log(
        db,
        action="AUTH_PASSWORD_RESET_REQUESTED",
        resource_type="user",
        actor_user_id=user.id,
        resource_id=user.id,
        ip_address=ip_address,
    )
    await db.commit()
    await dispatcher.send_password_reset(email=user.email, token=raw_token)


async def reset_password_with_token(
    db: AsyncSession,
    *,
    token: str,
    new_password: str,
    ip_address: str | None,
) -> None:
    """Consume a single-use password reset token, update password, and revoke all sessions."""
    now = _utcnow()
    token_digest = hash_token(token)
    stmt = (
        select(PasswordResetToken, User)
        .join(User, User.id == PasswordResetToken.user_id)
        .where(PasswordResetToken.token_hash == token_digest)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise BadRequestError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Password reset token is invalid or has expired.",
        )

    reset_row, user = row
    if (
        reset_row.used_at is not None
        or reset_row.expires_at <= now
        or user.deleted_at is not None
        or not user.is_active
    ):
        raise BadRequestError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Password reset token is invalid or has expired.",
        )

    reset_row.used_at = now
    user.password_hash = hash_password(new_password)
    await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await record_audit_log(
        db,
        action="AUTH_PASSWORD_RESET_COMPLETED",
        resource_type="user",
        actor_user_id=user.id,
        resource_id=user.id,
        ip_address=ip_address,
    )
    await db.commit()


async def verify_email_with_token(
    db: AsyncSession,
    *,
    token: str,
    ip_address: str | None,
) -> None:
    """Consume a single-use verification token and mark user's email verified."""
    now = _utcnow()
    token_digest = hash_token(token)
    stmt = (
        select(EmailVerificationToken, User)
        .join(User, User.id == EmailVerificationToken.user_id)
        .where(EmailVerificationToken.token_hash == token_digest)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise BadRequestError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Email verification token is invalid or has expired.",
        )

    token_row, user = row
    if (
        token_row.used_at is not None
        or token_row.expires_at <= now
        or user.deleted_at is not None
    ):
        raise BadRequestError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Email verification token is invalid or has expired.",
        )

    token_row.used_at = now
    if user.email_verified_at is None:
        user.email_verified_at = now

    await record_audit_log(
        db,
        action="AUTH_EMAIL_VERIFIED",
        resource_type="user",
        actor_user_id=user.id,
        resource_id=user.id,
        ip_address=ip_address,
    )
    await db.commit()


async def resend_verification_email(
    db: AsyncSession,
    *,
    user: User,
    settings: Settings,
    dispatcher: AuthTokenDispatcher,
) -> None:
    """Issue a new verification token for an unverified authenticated user."""
    if user.email_verified_at is not None:
        return
    await _issue_email_verification_token(
        db, user=user, settings=settings, dispatcher=dispatcher
    )
    await db.commit()


async def exchange_neon_auth_session(
    db: AsyncSession,
    *,
    payload: NeonExchangeRequest,
    settings: Settings,
    ip_address: str | None,
    user_agent: str | None,
) -> AuthResult:
    """Verify a Neon Auth JWT via JWKS and return a LOCDOCT role-scoped session."""
    claims = verify_neon_auth_token(payload.neon_token, settings)
    now = _utcnow()

    stmt = select(User).where(User.email == claims.email, User.deleted_at.is_(None))
    user = (await db.execute(stmt)).scalar_one_or_none()

    if user is not None:
        if not user.is_active:
            raise UnauthorizedError(
                code="INACTIVE_USER",
                message="User account is inactive.",
            )
        if claims.email_verified and user.email_verified_at is None:
            user.email_verified_at = now
        auth_result = await _create_session_and_tokens(
            db,
            user=user,
            settings=settings,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await record_audit_log(
            db,
            action="AUTH_NEON_EXCHANGE_SUCCESS",
            resource_type="user",
            actor_user_id=user.id,
            resource_id=user.id,
            metadata={"neon_sub": claims.sub},
            ip_address=ip_address,
        )
        await db.commit()
        await db.refresh(user)
        return auth_result

    if payload.role is None or not payload.phone:
        raise BadRequestError(
            code="NEON_ONBOARDING_DETAILS_REQUIRED",
            message="Role and phone number are required for first-time Neon Auth registration.",
        )

    existing_phone = (
        await db.execute(
            select(User.id).where(User.phone == payload.phone, User.deleted_at.is_(None))
        )
    ).first()
    if existing_phone is not None:
        raise ConflictError(
            code="EMAIL_OR_PHONE_EXISTS",
            message="An account with that email or phone number already exists.",
        )

    user = User(
        email=claims.email,
        phone=payload.phone,
        password_hash=hash_password(generate_opaque_token(32)),
        role=payload.role.value,
        is_active=True,
        email_verified_at=now if claims.email_verified else None,
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise ConflictError(
            code="EMAIL_OR_PHONE_EXISTS",
            message="An account with that email or phone number already exists.",
        ) from exc

    resolved_name = payload.full_name or claims.name or claims.email.split("@")[0]
    await _create_role_profile(db, user=user, full_name=resolved_name)

    auth_result = await _create_session_and_tokens(
        db,
        user=user,
        settings=settings,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    await record_audit_log(
        db,
        action="AUTH_NEON_REGISTER_SUCCESS",
        resource_type="user",
        actor_user_id=user.id,
        resource_id=user.id,
        metadata={"role": payload.role.value, "neon_sub": claims.sub},
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(user)
    return auth_result
