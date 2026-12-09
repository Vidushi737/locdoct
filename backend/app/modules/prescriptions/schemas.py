"""Pydantic v2 schemas for prescriptions, items, and version history."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

PrescriptionStatus = Literal["DRAFT", "ISSUED", "AMENDED", "CANCELLED"]
FoodInstruction = Literal[
    "BEFORE_FOOD", "AFTER_FOOD", "WITH_FOOD", "ANYTIME", "EMPTY_STOMACH"
]


def _clean_opt(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class PrescriptionItemIn(BaseModel):
    """Medication line item input for draft/amendment payloads."""

    medicine_id: uuid.UUID | None = None
    medicine_name: str = Field(min_length=2, max_length=200)
    generic_name: str | None = Field(default=None, max_length=200)
    strength: str | None = Field(default=None, max_length=80)
    dosage_form: str | None = Field(default=None, max_length=80)
    dosage: str = Field(min_length=1, max_length=120)
    frequency: str = Field(min_length=1, max_length=120)
    duration: str = Field(min_length=1, max_length=120)
    food_instruction: FoodInstruction | None = None
    instructions: str | None = Field(default=None, max_length=1000)

    @field_validator("medicine_name", "dosage", "frequency", "duration")
    @classmethod
    def clean_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("generic_name", "strength", "dosage_form", "instructions")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        return _clean_opt(value)


class PrescriptionItemOut(BaseModel):
    """Serialized medication line item."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    prescription_id: uuid.UUID
    medicine_id: uuid.UUID | None
    medicine_name: str
    generic_name: str | None
    strength: str | None
    dosage_form: str | None
    dosage: str
    frequency: str
    duration: str
    food_instruction: FoodInstruction | None
    instructions: str | None
    sort_order: int


class PrescriptionDraftRequest(BaseModel):
    """Create or update a DRAFT prescription."""

    items: list[PrescriptionItemIn] = Field(default_factory=list, max_length=50)


class PrescriptionAmendRequest(BaseModel):
    """Amend an issued prescription (creates a new immutable snapshot version)."""

    reason: str = Field(min_length=3, max_length=1000)
    items: list[PrescriptionItemIn] = Field(min_length=1, max_length=50)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Amendment reason must be at least 3 characters.")
        return cleaned


class PrescriptionVersionOut(BaseModel):
    """Immutable snapshot metadata for a prescription version."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    prescription_id: uuid.UUID
    version: int
    snapshot: dict[str, Any]
    created_by_user_id: uuid.UUID
    reason: str | None
    created_at: datetime


class PrescriptionOut(BaseModel):
    """Digital prescription summary and current line items."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    consultation_id: uuid.UUID
    doctor_id: uuid.UUID
    patient_id: uuid.UUID
    doctor_name: str | None = None
    doctor_specialization: str | None = None
    doctor_verification_status: str | None = None
    patient_name: str | None = None
    number: str
    status: PrescriptionStatus
    version: int
    issued_at: datetime | None
    cancelled_at: datetime | None
    created_at: datetime
    updated_at: datetime
    items: list[PrescriptionItemOut] = Field(default_factory=list)
