"""ARQ worker configuration, notification outbox drainer, and reminder cron jobs."""

import logging
from typing import Any

from arq import cron
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.db import models as _models  # noqa: F401
from app.db.session import create_engine_and_sessionmaker
from app.modules.notifications.service import enqueue_due_reminders, process_outbox_batch

logger = logging.getLogger(__name__)


async def ping_task(ctx: dict[str, Any]) -> str:
    """Minimal liveness task for worker verification."""
    logger.info("Worker ping task executed")
    return "pong"


async def drain_notifications_outbox_task(ctx: dict[str, Any]) -> int:
    """Periodic worker task draining transactional notification_outbox rows."""
    settings = get_settings()
    engine, session_factory = create_engine_and_sessionmaker(settings)
    if engine is None or session_factory is None:
        return 0
    try:
        async with session_factory() as db:
            return await process_outbox_batch(db, settings=settings)
    finally:
        await engine.dispose()


async def schedule_reminders_task(ctx: dict[str, Any]) -> int:
    """Periodic worker task enqueueing deduped 24h/2h appointment and follow-up reminders."""
    settings = get_settings()
    engine, session_factory = create_engine_and_sessionmaker(settings)
    if engine is None or session_factory is None:
        return 0
    try:
        async with session_factory() as db:
            return await enqueue_due_reminders(db)
    finally:
        await engine.dispose()


def get_redis_settings() -> RedisSettings:
    """Build ARQ RedisSettings from environment configuration."""
    settings = get_settings()
    if settings.redis_url:
        return RedisSettings.from_dsn(settings.redis_url)
    return RedisSettings()


def build_worker_settings() -> dict[str, Any]:
    """Build ARQ worker settings dictionary from runtime environment."""
    return {
        "functions": [ping_task, drain_notifications_outbox_task, schedule_reminders_task],
        "cron_jobs": [
            cron(drain_notifications_outbox_task, second={0, 30}),
            cron(schedule_reminders_task, minute={0, 15, 30, 45}),
        ],
        "redis_settings": get_redis_settings(),
    }


class WorkerSettings:
    """ARQ CLI-compatible worker settings."""

    functions = [ping_task, drain_notifications_outbox_task, schedule_reminders_task]
    cron_jobs = [
        cron(drain_notifications_outbox_task, second={0, 30}),
        cron(schedule_reminders_task, minute={0, 15, 30, 45}),
    ]
    redis_settings = get_redis_settings()
