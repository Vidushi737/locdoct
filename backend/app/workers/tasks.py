"""ARQ worker configuration and task definitions (expanded in Phase 9)."""

import logging
from typing import Any

from arq.connections import RedisSettings

from app.core.config import get_settings

logger = logging.getLogger(__name__)


async def ping_task(ctx: dict[str, Any]) -> str:
    """Minimal liveness task for worker verification."""
    logger.info("Worker ping task executed")
    return "pong"


def get_redis_settings() -> RedisSettings:
    """Build ARQ RedisSettings from environment configuration."""
    settings = get_settings()
    if settings.redis_url:
        return RedisSettings.from_dsn(settings.redis_url)
    return RedisSettings()


def build_worker_settings() -> dict[str, Any]:
    """Build ARQ worker settings dictionary from runtime environment."""
    return {
        "functions": [ping_task],
        "redis_settings": get_redis_settings(),
    }


class WorkerSettings:
    """ARQ CLI-compatible worker settings."""

    functions = [ping_task]
    redis_settings = get_redis_settings()
