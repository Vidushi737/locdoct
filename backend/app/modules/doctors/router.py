"""HTTP router for doctor profiles, qualifications, private uploads, and public profile."""

import uuid
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.deps import get_db, get_settings_dep, require_role
from app.core.rate_limit import get_client_ip
from app.core.security import UserRole
from app.core.storage import MalwareScanner, StorageBackend, get_storage_backend
from app.modules.auth.models import User
from app.modules.doctors.schemas import (
    DoctorBookingSettingsUpdate,
    DoctorPrivateProfileOut,
    DoctorProfileUpdate,
    DoctorPublicProfileOut,
    DocumentType,
    PaginatedDoctorSearchOut,
    QualificationIn,
    QualificationOut,
    VerificationDocumentOut,
    VerificationStatusOut,
)
from app.modules.doctors.service import (
    add_doctor_qualification,
    delete_doctor_qualification,
    get_doctor_private_profile,
    get_doctor_public_profile,
    list_doctor_qualifications,
    list_verification_documents,
    read_doctor_public_photo,
    read_owned_verification_document,
    search_doctors,
    submit_doctor_verification,
    update_doctor_booking_settings,
    update_doctor_profile,
    update_doctor_qualification,
    upload_doctor_photo,
    upload_verification_document,
)
from app.modules.doctors.verification import VerificationProvider

router = APIRouter(prefix="/doctors", tags=["doctors"])


def _get_storage(request: Request, settings: Settings) -> StorageBackend:
    override = getattr(request.app.state, "storage_backend", None)
    return override if override is not None else get_storage_backend(settings)


def _get_scanner(request: Request) -> MalwareScanner | None:
    return getattr(request.app.state, "malware_scanner", None)


def _get_verification_provider(request: Request) -> VerificationProvider | None:
    return getattr(request.app.state, "verification_provider", None)


@router.get("/me", response_model=DoctorPrivateProfileOut)
async def get_my_doctor_profile(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> DoctorPrivateProfileOut:
    return await get_doctor_private_profile(
        db, user=current_user, api_v1_prefix=settings.api_v1_prefix
    )


@router.put("/me", response_model=DoctorPrivateProfileOut)
async def update_my_doctor_profile(
    payload: DoctorProfileUpdate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> DoctorPrivateProfileOut:
    return await update_doctor_profile(
        db, user=current_user, payload=payload, api_v1_prefix=settings.api_v1_prefix
    )


@router.put("/me/booking-settings", response_model=DoctorPrivateProfileOut)
async def update_my_booking_settings(
    payload: DoctorBookingSettingsUpdate,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> DoctorPrivateProfileOut:
    return await update_doctor_booking_settings(
        db, user=current_user, payload=payload, api_v1_prefix=settings.api_v1_prefix
    )


@router.post("/me/photo", response_model=DoctorPrivateProfileOut)
async def upload_my_photo(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> DoctorPrivateProfileOut:
    raw_bytes = await file.read()
    return await upload_doctor_photo(
        db,
        user=current_user,
        data=raw_bytes,
        filename=file.filename,
        settings=settings,
        storage=_get_storage(request, settings),
        scanner=_get_scanner(request),
        api_v1_prefix=settings.api_v1_prefix,
    )


@router.get("/me/qualifications", response_model=list[QualificationOut])
async def get_my_qualifications(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[QualificationOut]:
    return await list_doctor_qualifications(db, user=current_user)


@router.post(
    "/me/qualifications",
    response_model=QualificationOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_qualification(
    payload: QualificationIn,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> QualificationOut:
    return await add_doctor_qualification(db, user=current_user, payload=payload)


@router.put("/me/qualifications/{qualification_id}", response_model=QualificationOut)
async def edit_my_qualification(
    qualification_id: uuid.UUID,
    payload: QualificationIn,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> QualificationOut:
    return await update_doctor_qualification(
        db, user=current_user, qualification_id=qualification_id, payload=payload
    )


@router.delete("/me/qualifications/{qualification_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_my_qualification(
    qualification_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    await delete_doctor_qualification(db, user=current_user, qualification_id=qualification_id)


@router.get("/me/documents", response_model=list[VerificationDocumentOut])
async def get_my_documents(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[VerificationDocumentOut]:
    return await list_verification_documents(db, user=current_user)


@router.post(
    "/me/documents",
    response_model=VerificationDocumentOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_my_document(
    request: Request,
    document_type: DocumentType = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> VerificationDocumentOut:
    raw_bytes = await file.read()
    return await upload_verification_document(
        db,
        user=current_user,
        document_type=document_type,
        data=raw_bytes,
        filename=file.filename,
        settings=settings,
        storage=_get_storage(request, settings),
        scanner=_get_scanner(request),
    )


@router.get("/me/documents/{document_id}/download")
async def download_my_document(
    document_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> Response:
    stored_file, data = await read_owned_verification_document(
        db,
        user=current_user,
        document_id=document_id,
        storage=_get_storage(request, settings),
    )
    return Response(
        content=data,
        media_type=stored_file.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{stored_file.original_filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/me/submit-verification", response_model=VerificationStatusOut)
async def submit_verification(
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> VerificationStatusOut:
    return await submit_doctor_verification(
        db,
        user=current_user,
        provider=_get_verification_provider(request),
        ip_address=get_client_ip(request),
    )


@router.get("/search", response_model=PaginatedDoctorSearchOut)
async def search_public_doctors(
    lat: Annotated[float | None, Query(ge=-90.0, le=90.0)] = None,
    lng: Annotated[float | None, Query(ge=-180.0, le=180.0)] = None,
    radius_km: Annotated[float, Query(gt=0.0, le=500.0)] = 10.0,
    q: Annotated[str | None, Query(max_length=120)] = None,
    city: Annotated[str | None, Query(max_length=120)] = None,
    pincode: Annotated[str | None, Query(max_length=20)] = None,
    area: Annotated[str | None, Query(max_length=160)] = None,
    specialization: Annotated[str | None, Query(max_length=120)] = None,
    fee_min: Annotated[Decimal | None, Query(ge=Decimal("0"))] = None,
    fee_max: Annotated[Decimal | None, Query(ge=Decimal("0"))] = None,
    available_on: Annotated[date | None, Query()] = None,
    consultation_day: Annotated[int | None, Query(ge=0, le=6)] = None,
    availability_window: Annotated[Literal["today", "tomorrow", "week"] | None, Query()] = None,
    time_of_day: Annotated[Literal["morning", "afternoon", "evening"] | None, Query()] = None,
    available_only: Annotated[bool, Query()] = False,
    verified_only: Annotated[bool, Query()] = False,
    sort: Annotated[
        Literal["distance", "availability", "name", "fee", "experience"], Query()
    ] = "distance",
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> PaginatedDoctorSearchOut:
    return await search_doctors(
        db,
        api_v1_prefix=settings.api_v1_prefix,
        lat=lat,
        lng=lng,
        radius_km=radius_km,
        q=q,
        city=city,
        pincode=pincode,
        area=area,
        specialization=specialization,
        fee_min=fee_min,
        fee_max=fee_max,
        available_on=available_on,
        consultation_day=consultation_day,
        availability_window=availability_window,
        time_of_day=time_of_day,
        available_only=available_only,
        verified_only=verified_only,
        sort=sort,
        page=page,
        limit=limit,
    )


@router.get("/{doctor_id}", response_model=DoctorPublicProfileOut)
async def get_public_doctor_profile(
    doctor_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> DoctorPublicProfileOut:
    return await get_doctor_public_profile(
        db, doctor_id=doctor_id, api_v1_prefix=settings.api_v1_prefix
    )


@router.get("/{doctor_id}/photo")
async def get_doctor_photo(
    doctor_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> Response:
    stored_file, data = await read_doctor_public_photo(
        db, doctor_id=doctor_id, storage=_get_storage(request, settings)
    )
    return Response(
        content=data,
        media_type=stored_file.mime_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=300",
        },
    )
