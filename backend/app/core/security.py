"""Argon2id password hashing, JWT access tokens, and opaque token utilities."""

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from functools import lru_cache

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from jwt import InvalidTokenError, PyJWKClient, PyJWKClientError

from app.core.config import Settings
from app.core.errors import ServiceUnavailableError, UnauthorizedError


class UserRole(StrEnum):
    """Strictly enforced two-role model for LOCDOCT."""

    PATIENT = "PATIENT"
    DOCTOR = "DOCTOR"


_PASSWORD_HASHER = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=1,
)


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _PASSWORD_HASHER.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    try:
        return _PASSWORD_HASHER.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    """Return True if stored hash parameters should be upgraded."""
    return _PASSWORD_HASHER.check_needs_rehash(password_hash)


def generate_opaque_token(num_bytes: int = 48) -> str:
    """Generate a URL-safe cryptographically random token."""
    return secrets.token_urlsafe(num_bytes)


def hash_token(token: str) -> str:
    """Return the SHA-256 hex digest of an opaque token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class AccessTokenClaims:
    """Decoded claims verified from a LOCDOCT access JWT."""

    user_id: uuid.UUID
    role: UserRole
    session_id: uuid.UUID


def _require_jwt_secret(settings: Settings) -> str:
    if not settings.jwt_secret_key:
        raise ServiceUnavailableError(
            code="AUTH_NOT_CONFIGURED",
            message="JWT signing secret is not configured.",
        )
    return settings.jwt_secret_key


def create_access_token(
    *,
    user_id: uuid.UUID,
    role: UserRole,
    session_id: uuid.UUID,
    settings: Settings,
) -> str:
    """Mint a short-lived signed access JWT with sub, role, and sid claims."""
    secret = _require_jwt_secret(settings)
    now = datetime.now(UTC)
    exp = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": str(user_id),
        "role": role.value,
        "sid": str(session_id),
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "jti": str(uuid.uuid4()),
    }
    return jwt.encode(payload, secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str, settings: Settings) -> AccessTokenClaims:
    """Verify signature, expiration, and required claims of an access JWT."""
    secret = _require_jwt_secret(settings)
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "role", "sid", "exp", "type"]},
        )
    except InvalidTokenError as exc:
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Invalid or expired access token.",
        ) from exc

    if payload.get("type") != "access":
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Invalid access token type.",
        )

    try:
        user_id = uuid.UUID(str(payload["sub"]))
        role = UserRole(str(payload["role"]))
        session_id = uuid.UUID(str(payload["sid"]))
    except (ValueError, KeyError) as exc:
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Malformed access token claims.",
        ) from exc

    return AccessTokenClaims(user_id=user_id, role=role, session_id=session_id)


@dataclass(frozen=True)
class NeonAuthClaims:
    """Verified identity claims decoded from a Neon Auth JWT."""

    sub: str
    email: str
    email_verified: bool
    name: str | None


@lru_cache(maxsize=4)
def _get_neon_jwk_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url, cache_keys=True)


def verify_neon_auth_token(token: str, settings: Settings) -> NeonAuthClaims:
    """Verify an EdDSA/RSA/EC Neon Auth JWT against the configured JWKS endpoint."""
    if not settings.neon_auth_jwks_url:
        raise ServiceUnavailableError(
            code="NEON_AUTH_NOT_CONFIGURED",
            message="Neon Auth JWKS URL is not configured.",
        )

    try:
        signing_key = _get_neon_jwk_client(settings.neon_auth_jwks_url).get_signing_key_from_jwt(
            token
        )
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["EdDSA", "RS256", "ES256"],
            options={"verify_aud": False, "require": ["sub", "exp"]},
        )
    except (PyJWKClientError, InvalidTokenError) as exc:
        raise UnauthorizedError(
            code="INVALID_NEON_TOKEN",
            message="Invalid or expired Neon Auth token.",
        ) from exc

    email = str(payload.get("email") or "").strip().lower()
    sub = str(payload.get("sub") or "").strip()
    if not email or not sub:
        raise UnauthorizedError(
            code="INVALID_NEON_TOKEN",
            message="Neon Auth token is missing required subject or email claims.",
        )

    raw_name = payload.get("name")
    name = " ".join(str(raw_name).strip().split()) if raw_name else None
    return NeonAuthClaims(
        sub=sub,
        email=email,
        email_verified=bool(payload.get("email_verified", False)),
        name=name or None,
    )
