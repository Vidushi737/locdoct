"""HTTP router for clinical consultations and diagnoses."""

import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_db, require_role
from app.core.rate_limit import get_client_ip
from app.core.security import UserRole
from app.modules.auth.models import User
from app.modules.consultations.schemas import (
    ConsultationCreateRequest,
    ConsultationOut,
    ConsultationUpdateRequest,
)
from app.modules.consultations.service import (
    create_consultation,
    get_consultation,
    get_consultation_by_appointment,
    update_consultation,
)

router = APIRouter(tags=["consultations"])


@router.post(
    "/appointments/{appointment_id}/consultation",
    response_model=ConsultationOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_consultation_endpoint(
    appointment_id: uuid.UUID,
    payload: ConsultationCreateRequest,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ConsultationOut:
    return await create_consultation(
        db,
        user=current_user,
        appointment_id=appointment_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/appointments/{appointment_id}/consultation", response_model=ConsultationOut)
async def get_consultation_by_appointment_endpoint(
    appointment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConsultationOut:
    return await get_consultation_by_appointment(
        db, user=current_user, appointment_id=appointment_id
    )


@router.get("/consultations/{consultation_id}", response_model=ConsultationOut)
async def get_consultation_endpoint(
    consultation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConsultationOut:
    return await get_consultation(db, user=current_user, consultation_id=consultation_id)


@router.put("/consultations/{consultation_id}", response_model=ConsultationOut)
async def update_consultation_endpoint(
    consultation_id: uuid.UUID,
    payload: ConsultationUpdateRequest,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ConsultationOut:
    return await update_consultation(
        db,
        user=current_user,
        consultation_id=consultation_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
