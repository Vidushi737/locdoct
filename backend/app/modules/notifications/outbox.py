"""Transactional domain outbox helper (events consumed by Phase 9 worker)."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.models import NotificationOutbox


def enqueue_outbox_event(
    db: AsyncSession,
    *,
    event_type: str,
    idempotency_key: str,
    payload: dict[str, Any],
    channel: str = "IN_APP",
) -> None:
    """Insert an outbox record inside the caller's active DB transaction."""
    db.add(
        NotificationOutbox(
            event_type=event_type,
            channel=channel,
            payload=payload,
            status="PENDING",
            idempotency_key=idempotency_key,
        )
    )
