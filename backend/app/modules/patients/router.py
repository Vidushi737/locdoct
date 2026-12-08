"""HTTP router for patient profiles, location, allergies, and emergency contacts."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_role
from app.core.security import UserRole
from app.modules.auth.models import User
from app.modules.patients.schemas import (
    AllergyIn,
    AllergyOut,
    EmergencyContactIn,
    EmergencyContactOut,
    LocationOut,
    LocationUpdate,
    PatientProfileOut,
    PatientProfileUpdate,
)
from app.modules.patients.service import (
    create_allergy,
    create_emergency_contact,
    delete_allergy,
    delete_emergency_contact,
    get_patient_profile,
    list_allergies,
    list_emergency_contacts,
    update_allergy,
    update_emergency_contact,
    update_patient_location,
    update_patient_profile,
)

router = APIRouter(prefix="/patients", tags=["patients"])


@router.get("/me", response_model=PatientProfileOut)
async def get_my_profile(
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> PatientProfileOut:
    return await get_patient_profile(db, user=current_user)


@router.put("/me", response_model=PatientProfileOut)
async def update_my_profile(
    payload: PatientProfileUpdate,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> PatientProfileOut:
    return await update_patient_profile(db, user=current_user, payload=payload)


@router.put("/me/location", response_model=LocationOut)
async def update_my_location(
    payload: LocationUpdate,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> LocationOut:
    return await update_patient_location(db, user=current_user, payload=payload)


@router.get("/me/allergies", response_model=list[AllergyOut])
async def get_my_allergies(
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> list[AllergyOut]:
    return await list_allergies(db, user=current_user)


@router.post("/me/allergies", response_model=AllergyOut, status_code=status.HTTP_201_CREATED)
async def add_my_allergy(
    payload: AllergyIn,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> AllergyOut:
    return await create_allergy(db, user=current_user, payload=payload)


@router.put("/me/allergies/{allergy_id}", response_model=AllergyOut)
async def edit_my_allergy(
    allergy_id: uuid.UUID,
    payload: AllergyIn,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> AllergyOut:
    return await update_allergy(db, user=current_user, allergy_id=allergy_id, payload=payload)


@router.delete("/me/allergies/{allergy_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_my_allergy(
    allergy_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> None:
    await delete_allergy(db, user=current_user, allergy_id=allergy_id)


@router.get("/me/emergency-contacts", response_model=list[EmergencyContactOut])
async def get_my_emergency_contacts(
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> list[EmergencyContactOut]:
    return await list_emergency_contacts(db, user=current_user)


@router.post(
    "/me/emergency-contacts",
    response_model=EmergencyContactOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_my_emergency_contact(
    payload: EmergencyContactIn,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> EmergencyContactOut:
    return await create_emergency_contact(db, user=current_user, payload=payload)


@router.put("/me/emergency-contacts/{contact_id}", response_model=EmergencyContactOut)
async def edit_my_emergency_contact(
    contact_id: uuid.UUID,
    payload: EmergencyContactIn,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> EmergencyContactOut:
    return await update_emergency_contact(
        db, user=current_user, contact_id=contact_id, payload=payload
    )


@router.delete("/me/emergency-contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_my_emergency_contact(
    contact_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.PATIENT)),
    db: AsyncSession = Depends(get_db),
) -> None:
    await delete_emergency_contact(db, user=current_user, contact_id=contact_id)
