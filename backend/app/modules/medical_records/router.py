"""HTTP router for private medical records, authorized file downloads, and doctor views."""

import uuid

from fastapi import APIRouter, Depends, File, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.deps import get_current_user, get_db, get_settings_dep, require_role
from app.core.rate_limit import get_client_ip
from app.core.security import UserRole
from app.core.storage import MalwareScanner, StorageBackend, get_storage_backend
from app.modules.auth.models import User
from app.modules.medical_records.schemas import (
    DoctorPatientListItemOut,
    DoctorPatientSummaryOut,
    MedicalFileOut,
    MedicalRecordAccessLogOut,
    MedicalRecordCreateRequest,
    MedicalRecordOut,
    MedicalRecordSharingUpdate,
)
from app.modules.medical_records.service import (
    create_medical_record,
    download_medical_file,
    get_doctor_patient_summary,
    get_medical_record,
    list_doctor_patients,
    list_doctor_visible_patient_records,
    list_patient_access_logs,
    list_patient_own_records,
    soft_delete_medical_record,
    update_record_sharing,
    upload_medical_record_file,
)

router = APIRouter(tags=["medical-records"])


def _get_storage(request: Request, settings: Settings) -> StorageBackend:
    override = getattr(request.app.state, "storage_backend", None)
    return override if override is not None else get_storage_backend(settings)


def _get_scanner(request: Request) -> MalwareScanner | None:
    return getattr(request.app.state, "malware_scanner", None)


@router.post(
    "/medical-records",
    response_model=MedicalRecordOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_record_endpoint(
    payload: MedicalRecordCreateRequest,
    request: Request,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> MedicalRecordOut:
    return await create_medical_record(
        db,
        user=current_user,
        payload=payload,
        api_v1_prefix=settings.api_v1_prefix,
        ip_address=get_client_ip(request),
    )


@router.get("/medical-records", response_model=list[MedicalRecordOut])
async def list_records_endpoint(
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> list[MedicalRecordOut]:
    return await list_patient_own_records(
        db, user=current_user, api_v1_prefix=settings.api_v1_prefix
    )


@router.get("/medical-records/access-logs", response_model=list[MedicalRecordAccessLogOut])
async def list_access_logs_endpoint(
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> list[MedicalRecordAccessLogOut]:
    return await list_patient_access_logs(db, user=current_user)


@router.get("/medical-records/{record_id}", response_model=MedicalRecordOut)
async def get_record_endpoint(
    record_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> MedicalRecordOut:
    return await get_medical_record(
        db,
        user=current_user,
        record_id=record_id,
        api_v1_prefix=settings.api_v1_prefix,
        ip_address=get_client_ip(request),
    )


@router.patch("/medical-records/{record_id}/sharing", response_model=MedicalRecordOut)
async def update_sharing_endpoint(
    record_id: uuid.UUID,
    payload: MedicalRecordSharingUpdate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> MedicalRecordOut:
    return await update_record_sharing(
        db,
        user=current_user,
        record_id=record_id,
        payload=payload,
        api_v1_prefix=settings.api_v1_prefix,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/medical-records/{record_id}/files",
    response_model=MedicalFileOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_record_file_endpoint(
    record_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> MedicalFileOut:
    data = await file.read()
    return await upload_medical_record_file(
        db,
        user=current_user,
        record_id=record_id,
        filename=file.filename,
        data=data,
        storage=_get_storage(request, settings),
        scanner=_get_scanner(request),
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.delete("/medical-records/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_record_endpoint(
    record_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await soft_delete_medical_record(
        db,
        user=current_user,
        record_id=record_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/files/{file_id}/download")
async def download_file_endpoint(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> Response:
    data, mime_type, filename = await download_medical_file(
        db,
        user=current_user,
        file_id=file_id,
        storage=_get_storage(request, settings),
        ip_address=get_client_ip(request),
    )
    return Response(
        content=data,
        media_type=mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/doctor/patients", response_model=list[DoctorPatientListItemOut])
async def list_doctor_patients_endpoint(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[DoctorPatientListItemOut]:
    return await list_doctor_patients(db, user=current_user)


@router.get("/doctor/patients/{patient_id}/summary", response_model=DoctorPatientSummaryOut)
async def get_doctor_patient_summary_endpoint(
    patient_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> DoctorPatientSummaryOut:
    return await get_doctor_patient_summary(
        db,
        user=current_user,
        patient_id=patient_id,
        api_v1_prefix=settings.api_v1_prefix,
        ip_address=get_client_ip(request),
    )


@router.get("/doctor/patients/{patient_id}/records", response_model=list[MedicalRecordOut])
async def list_doctor_patient_records_endpoint(
    patient_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings_dep),
) -> list[MedicalRecordOut]:
    return await list_doctor_visible_patient_records(
        db,
        user=current_user,
        patient_id=patient_id,
        api_v1_prefix=settings.api_v1_prefix,
        ip_address=get_client_ip(request),
    )
