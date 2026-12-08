"""HTTP router for doctor-owned clinic chamber management."""

import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_role
from app.core.security import UserRole
from app.modules.auth.models import User
from app.modules.chambers.geocoding import GeocodingProvider, get_geocoding_provider
from app.modules.chambers.schemas import ChamberCreate, ChamberOut, ChamberUpdate
from app.modules.chambers.service import (
    create_chamber,
    delete_my_chamber,
    get_my_chamber,
    list_my_chambers,
    update_my_chamber,
)

router = APIRouter(prefix="/chambers", tags=["chambers"])


def _get_geocoding(request: Request) -> GeocodingProvider:
    override = getattr(request.app.state, "geocoding_provider", None)
    return override if override is not None else get_geocoding_provider()


@router.post("", response_model=ChamberOut, status_code=status.HTTP_201_CREATED)
async def create_doctor_chamber(
    payload: ChamberCreate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ChamberOut:
    return await create_chamber(
        db,
        user=current_user,
        payload=payload,
        geocoding_provider=_get_geocoding(request),
    )


@router.get("", response_model=list[ChamberOut])
async def list_doctor_chambers(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[ChamberOut]:
    return await list_my_chambers(db, user=current_user)


@router.get("/{chamber_id}", response_model=ChamberOut)
async def get_doctor_chamber(
    chamber_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ChamberOut:
    return await get_my_chamber(db, user=current_user, chamber_id=chamber_id)


@router.put("/{chamber_id}", response_model=ChamberOut)
async def update_doctor_chamber(
    chamber_id: uuid.UUID,
    payload: ChamberUpdate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ChamberOut:
    return await update_my_chamber(
        db,
        user=current_user,
        chamber_id=chamber_id,
        payload=payload,
        geocoding_provider=_get_geocoding(request),
    )


@router.delete("/{chamber_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_doctor_chamber(
    chamber_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_my_chamber(db, user=current_user, chamber_id=chamber_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
