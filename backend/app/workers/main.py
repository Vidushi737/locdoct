"""CLI entrypoint for running or health-checking the background worker."""

import argparse
import asyncio
import sys

from arq import run_worker
from redis.asyncio import Redis

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.workers.tasks import build_worker_settings


async def check_worker_dependencies() -> bool:
    """Verify Redis reachability for container healthcheck."""
    settings = get_settings()
    if not settings.redis_url:
        return False
    client = Redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=2)
    try:
        return bool(await client.ping())
    except Exception:  # noqa: BLE001
        return False
    finally:
        await client.aclose()


def main() -> None:
    parser = argparse.ArgumentParser(description="LOCDOCT background worker")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify worker dependencies and exit",
    )
    args = parser.parse_args()

    settings = get_settings()
    configure_logging(settings.log_level)

    if args.check:
        ok = asyncio.run(check_worker_dependencies())
        sys.exit(0 if ok else 1)

    run_worker(build_worker_settings())


if __name__ == "__main__":
    main()
