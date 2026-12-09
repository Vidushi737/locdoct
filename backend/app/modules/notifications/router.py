"""HTTP router for user notifications and unread badge count."""

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_db
from app.modules.auth.models import User
from app.modules.notifications.schemas import NotificationOut, UnreadCountOut
from app.modules.notifications.service import (
    get_unread_count,
    list_user_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationOut])
async def list_notifications_endpoint(
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[NotificationOut]:
    return await list_user_notifications(db, user=current_user, limit=limit)


@router.get("/unread-count", response_model=UnreadCountOut)
async def get_unread_count_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UnreadCountOut:
    count = await get_unread_count(db, user=current_user)
    return UnreadCountOut(unread_count=count)


@router.post("/{notification_id}/read", response_model=NotificationOut)
async def mark_read_endpoint(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NotificationOut:
    return await mark_notification_read(db, user=current_user, notification_id=notification_id)


@router.post("/read-all", response_model=UnreadCountOut)
async def mark_all_read_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UnreadCountOut:
    await mark_all_notifications_read(db, user=current_user)
    return UnreadCountOut(unread_count=0)
