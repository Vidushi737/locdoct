"""HTTP router for MedFind medicine search, nearby pharmacies, and patient enquiries."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_role
from app.core.rate_limit import get_client_ip
from app.core.security import UserRole
from app.modules.auth.models import User
from app.modules.medfind.schemas import (
    MedicineAvailabilityResponse,
    MedicineEnquiryCreateRequest,
    MedicineEnquiryOut,
    MedicineOut,
    NearbyPharmacyOut,
)
from app.modules.medfind.service import (
    PartnerInventoryAdapter,
    create_medicine_enquiry,
    find_nearby_pharmacies,
    get_medicine_availability,
    get_patient_enquiry,
    list_patient_enquiries,
    search_medicines,
)

router = APIRouter(prefix="/medfind", tags=["medfind"])


def _get_partner_adapter(request: Request) -> PartnerInventoryAdapter | None:
    return getattr(request.app.state, "medfind_partner_adapter", None)


@router.get("/medicines/search", response_model=list[MedicineOut])
async def search_medicines_endpoint(
    q: str | None = Query(default=None, max_length=120),
    strength: str | None = Query(default=None, max_length=60),
    form: str | None = Query(default=None, max_length=60),
    category: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=30, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> list[MedicineOut]:
    return await search_medicines(
        db,
        q=q,
        strength=strength,
        dosage_form=form,
        category=category,
        limit=limit,
    )


@router.get(
    "/medicines/{medicine_id}/availability",
    response_model=MedicineAvailabilityResponse,
)
async def get_medicine_availability_endpoint(
    medicine_id: uuid.UUID,
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_km: float = Query(default=25.0, ge=0.5, le=100.0),
    db: AsyncSession = Depends(get_db),
) -> MedicineAvailabilityResponse:
    return await get_medicine_availability(
        db,
        medicine_id=medicine_id,
        lat=lat,
        lng=lng,
        radius_km=radius_km,
    )


@router.get("/pharmacies/nearby", response_model=list[NearbyPharmacyOut])
async def find_nearby_pharmacies_endpoint(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    radius_km: float = Query(default=10.0, ge=0.5, le=100.0),
    medicine_id: Annotated[uuid.UUID | None, Query()] = None,
    sort: Literal["distance", "price"] = Query(default="distance"),
    db: AsyncSession = Depends(get_db),
) -> list[NearbyPharmacyOut]:
    return await find_nearby_pharmacies(
        db,
        lat=lat,
        lng=lng,
        radius_km=radius_km,
        medicine_id=medicine_id,
        sort=sort,
    )


@router.post(
    "/enquiries",
    response_model=MedicineEnquiryOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_enquiry_endpoint(
    payload: MedicineEnquiryCreateRequest,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> MedicineEnquiryOut:
    return await create_medicine_enquiry(
        db,
        user=current_user,
        payload=payload,
        idempotency_key=idempotency_key,
        dispatcher=_get_partner_adapter(request),
        ip_address=get_client_ip(request),
    )


@router.get("/enquiries", response_model=list[MedicineEnquiryOut])
async def list_enquiries_endpoint(
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> list[MedicineEnquiryOut]:
    return await list_patient_enquiries(db, user=current_user)


@router.get("/enquiries/{enquiry_id}", response_model=MedicineEnquiryOut)
async def get_enquiry_endpoint(
    enquiry_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> MedicineEnquiryOut:
    return await get_patient_enquiry(db, user=current_user, enquiry_id=enquiry_id)
