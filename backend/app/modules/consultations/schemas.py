"""Pydantic v2 schemas for consultations and structured diagnoses."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

DiagnosisType = Literal["PRIMARY", "SECONDARY", "PROVISIONAL", "DIFFERENTIAL"]


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class DiagnosisIn(BaseModel):
    """Diagnosis item authored by the doctor (manual entry only)."""

    description: str = Field(min_length=2, max_length=500)
    icd10_code: str | None = Field(default=None, max_length=32)
    diagnosis_type: DiagnosisType = "PRIMARY"

    @field_validator("description")
    @classmethod
    def clean_desc(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Diagnosis description must be at least 2 characters.")
        return cleaned

    @field_validator("icd10_code")
    @classmethod
    def clean_code(cls, value: str | None) -> str | None:
        cleaned = _clean_optional_text(value)
        return cleaned.upper() if cleaned else None


class DiagnosisOut(BaseModel):
    """Serialized diagnosis row."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    consultation_id: uuid.UUID
    description: str
    icd10_code: str | None
    diagnosis_type: DiagnosisType
    created_at: datetime


class ConsultationCreateRequest(BaseModel):
    """Create a clinical consultation for a CONFIRMED or COMPLETED appointment."""

    chief_complaint: str = Field(min_length=2, max_length=2000)
    symptoms: str | None = Field(default=None, max_length=4000)
    observations: str | None = Field(default=None, max_length=4000)
    notes: str | None = Field(default=None, max_length=4000)
    follow_up_recommendation: str | None = Field(default=None, max_length=2000)
    follow_up_date: date | None = None
    diagnoses: list[DiagnosisIn] = Field(default_factory=list, max_length=20)

    @field_validator("chief_complaint")
    @classmethod
    def clean_complaint(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Chief complaint must be at least 2 characters.")
        return cleaned

    @field_validator("symptoms", "observations", "notes", "follow_up_recommendation")
    @classmethod
    def clean_texts(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class ConsultationUpdateRequest(ConsultationCreateRequest):
    """Update an existing consultation authored by the doctor."""


class ConsultationOut(BaseModel):
    """Serialized clinical consultation with diagnoses."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    appointment_id: uuid.UUID
    doctor_id: uuid.UUID
    patient_id: uuid.UUID
    chief_complaint: str
    symptoms: str | None
    observations: str | None
    notes: str | None
    follow_up_recommendation: str | None
    follow_up_date: date | None
    consulted_at: datetime
    created_at: datetime
    updated_at: datetime
    diagnoses: list[DiagnosisOut] = Field(default_factory=list)
