"""Append-only audit logging helpers."""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_current_request_id
from app.modules.audit.models import AuditLog


async def record_audit_log(
    db: AsyncSession,
    *,
    action: str,
    resource_type: str,
    actor_user_id: uuid.UUID | None = None,
    actor_label: str | None = None,
    resource_id: uuid.UUID | None = None,
    metadata: dict[str, Any] | None = None,
    ip_address: str | None = None,
    request_id: str | None = None,
) -> AuditLog:
    """Append an audit log record to the active DB session."""
    entry = AuditLog(
        actor_user_id=actor_user_id,
        actor_label=actor_label,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        metadata_json=metadata or {},
        ip_address=ip_address,
        request_id=request_id or get_current_request_id(),
    )
    db.add(entry)
    return entry
