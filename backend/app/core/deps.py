"""FastAPI dependency injection helpers for DB, Redis, auth, and role guards."""

from collections.abc import AsyncGenerator, Callable, Coroutine
from datetime import UTC, datetime
from typing import Any

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError, ServiceUnavailableError, UnauthorizedError
from app.core.security import UserRole, decode_access_token
from app.modules.auth.models import User, UserSession

_bearer_scheme = HTTPBearer(auto_error=False)


def get_settings_dep(request: Request) -> Settings:
    """Provide active application settings (from app.state if configured)."""
    state_settings = getattr(request.app.state, "settings", None)
    return state_settings if isinstance(state_settings, Settings) else get_settings()


async def get_db(request: Request) -> AsyncGenerator[AsyncSession, None]:
    """Yield an async SQLAlchemy session from app state."""
    session_factory = getattr(request.app.state, "session_factory", None)
    if session_factory is None:
        raise ServiceUnavailableError(
            code="DATABASE_NOT_CONFIGURED",
            message="Database connection is not configured.",
        )
    async with session_factory() as session:
        yield session


def get_redis(request: Request) -> Redis | None:
    """Return configured Redis client from app state (or None if disabled)."""
    return getattr(request.app.state, "redis_client", None)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> User:
    """Validate Bearer JWT, active user status, and non-revoked session."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError(
            code="MISSING_TOKEN",
            message="Authentication credentials were not provided.",
        )

    claims = decode_access_token(credentials.credentials, settings)
    now = datetime.now(UTC)

    stmt = (
        select(User, UserSession)
        .join(UserSession, UserSession.user_id == User.id)
        .where(
            User.id == claims.user_id,
            User.deleted_at.is_(None),
            UserSession.id == claims.session_id,
        )
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise UnauthorizedError(
            code="INVALID_SESSION",
            message="Session is no longer valid.",
        )

    user, session = row
    if not user.is_active:
        raise UnauthorizedError(
            code="INACTIVE_USER",
            message="User account is inactive.",
        )
    if session.revoked_at is not None or session.rotated_at is not None:
        raise UnauthorizedError(
            code="SESSION_REVOKED",
            message="Session has been revoked.",
        )
    if session.expires_at <= now:
        raise UnauthorizedError(
            code="SESSION_EXPIRED",
            message="Session has expired.",
        )
    if user.role != claims.role.value:
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Token role mismatch.",
        )

    return user


def require_role(
    required_role: UserRole,
) -> Callable[..., Coroutine[Any, Any, User]]:
    """Return a dependency enforcing that the authenticated user holds required_role."""

    async def _role_guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role != required_role.value:
            raise ForbiddenError(
                code="FORBIDDEN_ROLE",
                message=f"This endpoint requires the {required_role.value} role.",
            )
        return current_user

    return _role_guard
