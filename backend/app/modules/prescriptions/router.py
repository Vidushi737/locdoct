"""HTTP router for digital prescriptions, versioning, and PDF download."""

import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_db, require_role
from app.core.rate_limit import get_client_ip
from app.core.security import UserRole
from app.modules.auth.models import User
from app.modules.prescriptions.schemas import (
    PrescriptionAmendRequest,
    PrescriptionDraftRequest,
    PrescriptionOut,
    PrescriptionVersionOut,
)
from app.modules.prescriptions.service import (
    amend_prescription,
    create_draft_prescription,
    get_prescription,
    issue_prescription,
    list_prescription_versions,
    list_prescriptions_for_user,
    render_prescription_pdf,
    update_draft_prescription,
)

router = APIRouter(tags=["prescriptions"])


@router.post(
    "/consultations/{consultation_id}/prescriptions",
    response_model=PrescriptionOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_draft_endpoint(
    consultation_id: uuid.UUID,
    payload: PrescriptionDraftRequest,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> PrescriptionOut:
    return await create_draft_prescription(
        db,
        user=current_user,
        consultation_id=consultation_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.put("/prescriptions/{prescription_id}", response_model=PrescriptionOut)
async def update_draft_endpoint(
    prescription_id: uuid.UUID,
    payload: PrescriptionDraftRequest,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> PrescriptionOut:
    return await update_draft_prescription(
        db,
        user=current_user,
        prescription_id=prescription_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post("/prescriptions/{prescription_id}/issue", response_model=PrescriptionOut)
async def issue_prescription_endpoint(
    prescription_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> PrescriptionOut:
    return await issue_prescription(
        db,
        user=current_user,
        prescription_id=prescription_id,
        ip_address=get_client_ip(request),
    )


@router.post("/prescriptions/{prescription_id}/amend", response_model=PrescriptionOut)
async def amend_prescription_endpoint(
    prescription_id: uuid.UUID,
    payload: PrescriptionAmendRequest,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> PrescriptionOut:
    return await amend_prescription(
        db,
        user=current_user,
        prescription_id=prescription_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get(
    "/prescriptions/{prescription_id}/versions",
    response_model=list[PrescriptionVersionOut],
)
async def list_versions_endpoint(
    prescription_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PrescriptionVersionOut]:
    return await list_prescription_versions(
        db, user=current_user, prescription_id=prescription_id
    )


@router.get("/prescriptions", response_model=list[PrescriptionOut])
async def list_prescriptions_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PrescriptionOut]:
    return await list_prescriptions_for_user(db, user=current_user)


@router.get("/prescriptions/{prescription_id}", response_model=PrescriptionOut)
async def get_prescription_endpoint(
    prescription_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PrescriptionOut:
    return await get_prescription(db, user=current_user, prescription_id=prescription_id)


@router.get("/prescriptions/{prescription_id}/pdf")
async def download_prescription_pdf_endpoint(
    prescription_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    pdf_bytes, filename = await render_prescription_pdf(
        db,
        user=current_user,
        prescription_id=prescription_id,
        ip_address=get_client_ip(request),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
