"""HTTP router for patient/doctor appointments, lifecycle actions, reschedules, and dashboard."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_db, require_role
from app.core.security import UserRole
from app.modules.appointments.schemas import (
    AppointmentCreate,
    AppointmentDetailOut,
    AppointmentNoteIn,
    AppointmentOut,
    AppointmentReasonIn,
    DailyScheduleOut,
    DoctorDashboardOut,
    DoctorRescheduleIn,
    PaginatedAppointmentsOut,
    PatientRescheduleRequestIn,
    RescheduleRequestOut,
)
from app.modules.appointments.service import (
    create_appointment,
    get_appointment_detail,
    get_doctor_daily_schedule,
    get_doctor_dashboard,
    list_doctor_appointments,
    list_patient_appointments,
    request_patient_reschedule,
    reschedule_appointment_by_doctor,
    transition_appointment_status,
    update_appointment_notes,
)
from app.modules.auth.models import User

router = APIRouter(tags=["appointments"])


@router.post(
    "/appointments",
    response_model=AppointmentOut,
    status_code=status.HTTP_201_CREATED,
)
async def book_appointment(
    payload: AppointmentCreate,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await create_appointment(
        db,
        user=current_user,
        payload=payload,
        idempotency_key=idempotency_key,
    )


@router.get("/appointments", response_model=PaginatedAppointmentsOut)
async def get_my_appointments(
    status_filter: Annotated[str | None, Query(alias="status")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedAppointmentsOut:
    return await list_patient_appointments(
        db,
        user=current_user,
        status_filter=status_filter,
        page=page,
        limit=limit,
    )


@router.get("/doctor/appointments", response_model=PaginatedAppointmentsOut)
async def get_doctor_inbox(
    status_filter: Annotated[str | None, Query(alias="status")] = None,
    date_filter: Annotated[date | None, Query(alias="date")] = None,
    chamber_id: Annotated[uuid.UUID | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedAppointmentsOut:
    return await list_doctor_appointments(
        db,
        user=current_user,
        status_filter=status_filter,
        date_filter=date_filter,
        chamber_id=chamber_id,
        page=page,
        limit=limit,
    )


@router.get("/doctor/dashboard", response_model=DoctorDashboardOut)
async def read_doctor_dashboard(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> DoctorDashboardOut:
    return await get_doctor_dashboard(db, user=current_user)


@router.get("/doctor/daily-schedule", response_model=DailyScheduleOut)
async def read_doctor_daily_schedule(
    date_param: Annotated[date | None, Query(alias="date")] = None,
    chamber_id: Annotated[uuid.UUID | None, Query()] = None,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> DailyScheduleOut:
    return await get_doctor_daily_schedule(
        db, user=current_user, target_date=date_param, chamber_id=chamber_id
    )


@router.get("/appointments/{appointment_id}", response_model=AppointmentDetailOut)
async def read_appointment_detail(
    appointment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AppointmentDetailOut:
    return await get_appointment_detail(
        db, user=current_user, appointment_id=appointment_id
    )


@router.post("/appointments/{appointment_id}/cancel", response_model=AppointmentOut)
async def cancel_appointment(
    appointment_id: uuid.UUID,
    payload: AppointmentReasonIn | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await transition_appointment_status(
        db,
        user=current_user,
        appointment_id=appointment_id,
        target_status="CANCELLED",
        reason=payload.reason if payload else None,
        require_doctor=False,
    )


@router.post("/appointments/{appointment_id}/confirm", response_model=AppointmentOut)
async def confirm_appointment(
    appointment_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await transition_appointment_status(
        db,
        user=current_user,
        appointment_id=appointment_id,
        target_status="CONFIRMED",
        require_doctor=True,
    )


@router.post("/appointments/{appointment_id}/reject", response_model=AppointmentOut)
async def reject_appointment(
    appointment_id: uuid.UUID,
    payload: AppointmentReasonIn | None = None,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await transition_appointment_status(
        db,
        user=current_user,
        appointment_id=appointment_id,
        target_status="REJECTED",
        reason=payload.reason if payload else None,
        require_doctor=True,
    )


@router.post("/appointments/{appointment_id}/complete", response_model=AppointmentOut)
async def complete_appointment(
    appointment_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await transition_appointment_status(
        db,
        user=current_user,
        appointment_id=appointment_id,
        target_status="COMPLETED",
        require_doctor=True,
    )


@router.post("/appointments/{appointment_id}/no-show", response_model=AppointmentOut)
async def mark_appointment_no_show(
    appointment_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await transition_appointment_status(
        db,
        user=current_user,
        appointment_id=appointment_id,
        target_status="NO_SHOW",
        require_doctor=True,
    )


@router.patch("/appointments/{appointment_id}/notes", response_model=AppointmentOut)
async def save_doctor_appointment_notes(
    appointment_id: uuid.UUID,
    payload: AppointmentNoteIn,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await update_appointment_notes(
        db, user=current_user, appointment_id=appointment_id, payload=payload
    )


@router.post(
    "/appointments/{appointment_id}/reschedule-request",
    response_model=RescheduleRequestOut,
    status_code=status.HTTP_201_CREATED,
)
async def submit_reschedule_request(
    appointment_id: uuid.UUID,
    payload: PatientRescheduleRequestIn,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> RescheduleRequestOut:
    return await request_patient_reschedule(
        db, user=current_user, appointment_id=appointment_id, payload=payload
    )


@router.post("/appointments/{appointment_id}/reschedule", response_model=AppointmentOut)
async def doctor_reschedule_appointment(
    appointment_id: uuid.UUID,
    payload: DoctorRescheduleIn,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> AppointmentOut:
    return await reschedule_appointment_by_doctor(
        db, user=current_user, appointment_id=appointment_id, payload=payload
    )
