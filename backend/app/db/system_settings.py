"""ORM model and typed reader for system_settings configuration."""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import DateTime, String, Text, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class SystemSetting(Base):
    """Typed key/value configuration stored in PostgreSQL."""

    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


@dataclass(frozen=True)
class SchedulingPolicy:
    """Scheduling and cancellation policy read from system_settings."""

    booking_min_lead_minutes: int = 30
    booking_max_advance_days: int = 30
    cancellation_min_hours: int = 2


async def get_scheduling_policy(db: AsyncSession) -> SchedulingPolicy:
    """Read scheduling policy values from system_settings with safe defaults."""
    keys = (
        "booking_min_lead_minutes",
        "booking_max_advance_days",
        "cancellation_min_hours",
    )
    rows = (
        await db.execute(select(SystemSetting).where(SystemSetting.key.in_(keys)))
    ).scalars().all()
    mapped = {row.key: row.value for row in rows}

    def _int_setting(name: str, default: int) -> int:
        raw = mapped.get(name)
        if isinstance(raw, int) and not isinstance(raw, bool):
            return raw
        if isinstance(raw, dict) and isinstance(raw.get("value"), int):
            return int(raw["value"])
        return default

    return SchedulingPolicy(
        booking_min_lead_minutes=max(0, _int_setting("booking_min_lead_minutes", 30)),
        booking_max_advance_days=max(1, _int_setting("booking_max_advance_days", 30)),
        cancellation_min_hours=max(0, _int_setting("cancellation_min_hours", 2)),
    )
