"""Pydantic schemas for doctor profiles, qualifications, documents, and public view."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.chambers.schemas import ChamberPublicOut

DocumentType = Literal["MEDICAL_REGISTRATION", "DEGREE_CERTIFICATE", "GOVT_ID"]
VerificationStatus = Literal["UNSUBMITTED", "PENDING", "VERIFIED", "REJECTED"]


class DoctorProfileUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    specialization: str = Field(min_length=2, max_length=120)
    registration_number: str | None = Field(default=None, max_length=80)
    registration_council: str | None = Field(default=None, max_length=120)
    experience_years: int = Field(default=0, ge=0, le=80)
    bio: str | None = Field(default=None, max_length=4000)

    @field_validator("full_name", "specialization")
    @classmethod
    def clean_required_str(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Field must be at least 2 characters.")
        return cleaned


class QualificationIn(BaseModel):
    degree: str = Field(min_length=1, max_length=120)
    institution: str = Field(min_length=2, max_length=200)
    completion_year: int | None = Field(default=None, ge=1950, le=2100)


class QualificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    degree: str
    institution: str
    completion_year: int | None
    created_at: datetime


class VerificationDocumentOut(BaseModel):
    id: uuid.UUID
    file_id: uuid.UUID
    document_type: str
    original_filename: str
    mime_type: str
    size_bytes: int
    submitted_at: datetime


class DoctorBookingSettingsUpdate(BaseModel):
    auto_confirm_appointments: bool
    pending_expiry_minutes: int = Field(default=30, ge=5, le=1440)


class DoctorPrivateProfileOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    full_name: str
    specialization: str
    registration_number: str | None
    registration_council: str | None
    experience_years: int
    bio: str | None
    photo_file_id: uuid.UUID | None
    photo_url: str | None
    verification_status: VerificationStatus
    is_verified: bool
    verified_at: datetime | None
    verification_notes: str | None
    auto_confirm_appointments: bool = False
    pending_expiry_minutes: int = 30
    qualifications: list[QualificationOut]
    verification_documents: list[VerificationDocumentOut]
    created_at: datetime
    updated_at: datetime


class DoctorPublicProfileOut(BaseModel):
    """Strictly public fields only — never leaks personal contact, reg number, or docs."""

    id: uuid.UUID
    full_name: str
    specialization: str
    registration_council: str | None
    experience_years: int
    bio: str | None
    photo_url: str | None
    verification_status: VerificationStatus
    is_verified: bool
    qualifications: list[QualificationOut]
    chambers: list[ChamberPublicOut]


class ChamberSearchOut(ChamberPublicOut):
    """Public chamber card annotated with distance from search point."""

    distance_km: float | None = None


class DoctorSearchItemOut(BaseModel):
    """Single doctor entry returned by Haversine + PostGIS geo-search."""

    id: uuid.UUID
    full_name: str
    specialization: str
    experience_years: int
    photo_url: str | None
    verification_status: VerificationStatus
    is_verified: bool
    min_fee: Decimal
    max_fee: Decimal
    currency: str
    distance_km: float | None
    qualifications: list[str] = Field(default_factory=list)
    today_slots_count: int = 0
    today_next_slot: datetime | None = None
    next_available_slot: datetime | None = None
    chambers: list[ChamberSearchOut]


class PaginatedDoctorSearchOut(BaseModel):
    """Paginated response envelope for doctor search."""

    items: list[DoctorSearchItemOut]
    page: int
    limit: int
    total: int


class VerificationStatusOut(BaseModel):
    doctor_id: uuid.UUID
    verification_status: VerificationStatus
    is_verified: bool
    verified_at: datetime | None
    verification_notes: str | None
