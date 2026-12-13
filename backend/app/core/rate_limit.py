"""Redis-backed rate limiting and brute-force login lockout protection."""

import hashlib
import ipaddress
from dataclasses import dataclass

from fastapi import Request
from redis.asyncio import Redis

from app.core.errors import AccountLockedError, TooManyRequestsError


@dataclass(frozen=True)
class RateLimitPolicy:
    """Declarative rate-limit configuration for an endpoint."""

    key_prefix: str
    max_requests: int
    window_seconds: int


LOGIN_RATE_LIMIT = RateLimitPolicy(
    key_prefix="rl:auth:login",
    max_requests=15,
    window_seconds=60,
)
REGISTER_RATE_LIMIT = RateLimitPolicy(
    key_prefix="rl:auth:register",
    max_requests=10,
    window_seconds=300,
)
FORGOT_PASSWORD_RATE_LIMIT = RateLimitPolicy(
    key_prefix="rl:auth:forgot",
    max_requests=5,
    window_seconds=300,
)
RESEND_VERIFY_RATE_LIMIT = RateLimitPolicy(
    key_prefix="rl:auth:verify_resend",
    max_requests=5,
    window_seconds=300,
)

MAX_FAILED_LOGINS = 5
FAILED_LOGIN_WINDOW_SECONDS = 900
LOCKOUT_DURATION_SECONDS = 900


def _parse_ip(value: str) -> str | None:
    try:
        return str(ipaddress.ip_address(value.strip()))
    except ValueError:
        return None


def get_client_ip(request: Request) -> str:
    """Return the client address appended by the trusted reverse proxy.

    The leftmost ``X-Forwarded-For`` entry is supplied by the caller, so using
    it would let an attacker rotate rate-limit and lockout keys per request.
    The rightmost hop is the address observed by the edge proxy; validate it as
    an IP literal and otherwise fall back to the direct socket peer.
    """
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        candidate = _parse_ip(forwarded.rsplit(",", 1)[-1])
        if candidate:
            return candidate
    if request.client and request.client.host:
        return _parse_ip(request.client.host) or request.client.host
    return "unknown"


def _hash_identifier(value: str) -> str:
    return hashlib.sha256(value.strip().lower().encode("utf-8")).hexdigest()[:24]


async def enforce_rate_limit(
    redis_client: Redis | None,
    policy: RateLimitPolicy,
    identifier: str,
) -> None:
    """Increment sliding counter in Redis and raise 429 when limit is exceeded."""
    if redis_client is None:
        return
    key = f"{policy.key_prefix}:{_hash_identifier(identifier)}"
    count = await redis_client.incr(key)
    if count == 1:
        await redis_client.expire(key, policy.window_seconds)
    if count > policy.max_requests:
        raise TooManyRequestsError()


async def check_login_lockout(
    redis_client: Redis | None,
    *,
    email: str,
    ip_address: str,
) -> None:
    """Raise 423 ACCOUNT_LOCKED if account+IP is currently locked out."""
    if redis_client is None:
        return
    lock_key = f"lock:auth:{_hash_identifier(email)}:{_hash_identifier(ip_address)}"
    if await redis_client.exists(lock_key):
        raise AccountLockedError()


async def record_failed_login(
    redis_client: Redis | None,
    *,
    email: str,
    ip_address: str,
) -> bool:
    """Record a failed login attempt; returns True if lockout was triggered."""
    if redis_client is None:
        return False
    ident = f"{_hash_identifier(email)}:{_hash_identifier(ip_address)}"
    fail_key = f"fail:auth:{ident}"
    lock_key = f"lock:auth:{ident}"
    attempts = await redis_client.incr(fail_key)
    if attempts == 1:
        await redis_client.expire(fail_key, FAILED_LOGIN_WINDOW_SECONDS)
    if attempts >= MAX_FAILED_LOGINS:
        await redis_client.set(lock_key, "1", ex=LOCKOUT_DURATION_SECONDS)
        return True
    return False


async def clear_failed_logins(
    redis_client: Redis | None,
    *,
    email: str,
    ip_address: str,
) -> None:
    """Clear failed login counter and lockout upon successful authentication."""
    if redis_client is None:
        return
    ident = f"{_hash_identifier(email)}:{_hash_identifier(ip_address)}"
    await redis_client.delete(f"fail:auth:{ident}", f"lock:auth:{ident}")
