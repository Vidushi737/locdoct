"""HTTP router for chamber schedules, breaks, doctor leaves, slot toggles, and availability."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_role
from app.core.security import UserRole
from app.modules.auth.models import User
from app.modules.scheduling.schemas import (
    BatchScheduleCreate,
    BreakCreate,
    BreakOut,
    ChamberAvailabilityOut,
    DateOverrideCreate,
    DateOverrideOut,
    LeaveCreate,
    LeaveOut,
    ScheduleCreate,
    ScheduleOut,
    ScheduleUpdate,
    SlotOut,
    SlotToggleRequest,
)
from app.modules.scheduling.service import (
    add_chamber_break,
    create_batch_chamber_schedules,
    create_chamber_schedule,
    create_doctor_leave,
    delete_chamber_break,
    delete_chamber_schedule,
    delete_date_override,
    delete_doctor_leave,
    get_chamber_availability,
    list_chamber_schedules,
    list_date_overrides,
    list_doctor_leaves,
    toggle_chamber_slot_by_range,
    toggle_slot_by_id,
    update_chamber_schedule,
    upsert_date_override,
)

router = APIRouter(tags=["scheduling"])


@router.get("/chambers/{chamber_id}/schedules", response_model=list[ScheduleOut])
async def get_schedules(
    chamber_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[ScheduleOut]:
    return await list_chamber_schedules(db, user=current_user, chamber_id=chamber_id)


@router.post(
    "/chambers/{chamber_id}/schedules",
    response_model=ScheduleOut,
    status_code=status.HTTP_201_CREATED,
)
async def post_schedule(
    chamber_id: uuid.UUID,
    payload: ScheduleCreate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ScheduleOut:
    return await create_chamber_schedule(
        db, user=current_user, chamber_id=chamber_id, payload=payload
    )


@router.post(
    "/chambers/{chamber_id}/schedules/batch",
    response_model=list[ScheduleOut],
    status_code=status.HTTP_201_CREATED,
)
async def post_batch_schedules(
    chamber_id: uuid.UUID,
    payload: BatchScheduleCreate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[ScheduleOut]:
    return await create_batch_chamber_schedules(
        db, user=current_user, chamber_id=chamber_id, payload=payload
    )


@router.put("/chambers/{chamber_id}/schedules/{schedule_id}", response_model=ScheduleOut)
async def put_schedule(
    chamber_id: uuid.UUID,
    schedule_id: uuid.UUID,
    payload: ScheduleUpdate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ScheduleOut:
    return await update_chamber_schedule(
        db,
        user=current_user,
        chamber_id=chamber_id,
        schedule_id=schedule_id,
        payload=payload,
    )


@router.delete(
    "/chambers/{chamber_id}/schedules/{schedule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_schedule(
    chamber_id: uuid.UUID,
    schedule_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_chamber_schedule(
        db, user=current_user, chamber_id=chamber_id, schedule_id=schedule_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/chambers/{chamber_id}/schedules/{schedule_id}/breaks",
    response_model=BreakOut,
    status_code=status.HTTP_201_CREATED,
)
async def post_break(
    chamber_id: uuid.UUID,
    schedule_id: uuid.UUID,
    payload: BreakCreate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> BreakOut:
    return await add_chamber_break(
        db,
        user=current_user,
        chamber_id=chamber_id,
        schedule_id=schedule_id,
        payload=payload,
    )


@router.delete(
    "/chambers/{chamber_id}/schedules/{schedule_id}/breaks/{break_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_break(
    chamber_id: uuid.UUID,
    schedule_id: uuid.UUID,
    break_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_chamber_break(
        db,
        user=current_user,
        chamber_id=chamber_id,
        schedule_id=schedule_id,
        break_id=break_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/doctors/me/leaves", response_model=list[LeaveOut])
async def get_my_leaves(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[LeaveOut]:
    return await list_doctor_leaves(db, user=current_user)


@router.post(
    "/doctors/me/leaves",
    response_model=LeaveOut,
    status_code=status.HTTP_201_CREATED,
)
async def post_my_leave(
    payload: LeaveCreate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> LeaveOut:
    return await create_doctor_leave(db, user=current_user, payload=payload)


@router.delete("/doctors/me/leaves/{leave_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_my_leave(
    leave_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_doctor_leave(db, user=current_user, leave_id=leave_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/chambers/{chamber_id}/overrides", response_model=list[DateOverrideOut])
async def get_chamber_overrides(
    chamber_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[DateOverrideOut]:
    return await list_date_overrides(db, user=current_user, chamber_id=chamber_id)


@router.put("/chambers/{chamber_id}/overrides", response_model=DateOverrideOut)
async def put_chamber_override(
    chamber_id: uuid.UUID,
    payload: DateOverrideCreate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> DateOverrideOut:
    return await upsert_date_override(db, user=current_user, chamber_id=chamber_id, payload=payload)


@router.delete(
    "/chambers/{chamber_id}/overrides/{override_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_chamber_override(
    chamber_id: uuid.UUID,
    override_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_date_override(
        db, user=current_user, chamber_id=chamber_id, override_id=override_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/slots/{slot_id}/close", response_model=SlotOut)
async def close_slot(
    slot_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> SlotOut:
    return await toggle_slot_by_id(db, user=current_user, slot_id=slot_id, target_status="CLOSED")


@router.post("/slots/{slot_id}/open", response_model=SlotOut)
async def open_slot(
    slot_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> SlotOut:
    return await toggle_slot_by_id(db, user=current_user, slot_id=slot_id, target_status="OPEN")


@router.post("/chambers/{chamber_id}/slots/close", response_model=SlotOut)
async def close_chamber_slot(
    chamber_id: uuid.UUID,
    payload: SlotToggleRequest,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> SlotOut:
    return await toggle_chamber_slot_by_range(
        db,
        user=current_user,
        chamber_id=chamber_id,
        slot_start=payload.slot_start,
        slot_end=payload.slot_end,
        target_status="CLOSED",
    )


@router.post("/chambers/{chamber_id}/slots/open", response_model=SlotOut)
async def open_chamber_slot(
    chamber_id: uuid.UUID,
    payload: SlotToggleRequest,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> SlotOut:
    return await toggle_chamber_slot_by_range(
        db,
        user=current_user,
        chamber_id=chamber_id,
        slot_start=payload.slot_start,
        slot_end=payload.slot_end,
        target_status="OPEN",
    )


@router.get("/chambers/{chamber_id}/availability", response_model=ChamberAvailabilityOut)
async def read_chamber_availability(
    chamber_id: uuid.UUID,
    from_date: Annotated[date, Query(alias="from")],
    to_date: Annotated[date, Query(alias="to")],
    include_unavailable: Annotated[bool, Query()] = False,
    db: AsyncSession = Depends(get_db),
) -> ChamberAvailabilityOut:
    return await get_chamber_availability(
        db,
        chamber_id=chamber_id,
        from_date=from_date,
        to_date=to_date,
        include_unavailable=include_unavailable,
    )
