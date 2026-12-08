"""Async SQLAlchemy engine, session factory, and DB health probe."""

from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings


def create_engine_and_sessionmaker(
    settings: Settings,
) -> tuple[AsyncEngine | None, async_sessionmaker[AsyncSession] | None]:
    """Create the async SQLAlchemy engine and session maker when DATABASE_URL is set."""
    if not settings.database_url:
        return None, None

    connect_args: dict[str, Any] = {}
    # PgBouncer transaction pooling (-pooler hosts on Neon) rejects custom startup parameters.
    if settings.database_url.startswith("postgresql") and "-pooler." not in settings.database_url:
        connect_args["server_settings"] = {
            "statement_timeout": str(settings.db_statement_timeout_ms)
        }

    engine = create_async_engine(
        settings.database_url,
        echo=settings.debug,
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_timeout=settings.db_pool_timeout_seconds,
        pool_pre_ping=True,
        connect_args=connect_args,
    )
    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    return engine, session_factory


async def check_database_health(engine: AsyncEngine | None) -> tuple[bool, str]:
    """Verify database connectivity via SELECT 1."""
    if engine is None:
        return False, "not configured"
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True, "ok"
    except Exception as exc:  # noqa: BLE001
        return False, str(exc.__class__.__name__)
