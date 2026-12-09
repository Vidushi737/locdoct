"""Pydantic v2 schemas for medical records, files, sharing, and doctor summaries."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

MedicalRecordType = Literal[
    "LAB_REPORT",
    "PRESCRIPTION",
    "IMAGING",
    "DISCHARGE_SUMMARY",
    "CLINICAL_NOTE",
    "OTHER",
]
MedicalRecordSource = Literal["PATIENT_UPLOAD", "CONSULTATION"]
AccessLogAction = Literal["VIEW", "DOWNLOAD", "UPLOAD", "DELETE"]


class MedicalFileOut(BaseModel):
    """Private attachment metadata (always downloaded via /files/{id}/download)."""

    id: uuid.UUID
    record_id: uuid.UUID
    original_filename: str
    mime_type: str
    size_bytes: int
    sha256: str
    uploaded_by_user_id: uuid.UUID
    created_at: datetime
    download_url: str


class MedicalRecordCreateRequest(BaseModel):
    """Create a patient or consultation medical record."""

    record_type: MedicalRecordType = "LAB_REPORT"
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    is_private: bool = False
    shared_with_doctor_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Title must be at least 2 characters.")
        return cleaned


class MedicalRecordSharingUpdate(BaseModel):
    """Update private visibility and explicit doctor sharing allowlist."""

    is_private: bool
    shared_with_doctor_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)


class MedicalRecordOut(BaseModel):
    """Serialized medical record with active attachments."""

    id: uuid.UUID
    patient_id: uuid.UUID
    record_type: MedicalRecordType
    title: str
    description: str | None
    recorded_by_user_id: uuid.UUID
    source: MedicalRecordSource
    is_private: bool
    shared_with_doctor_ids: list[str]
    created_at: datetime
    updated_at: datetime
    files: list[MedicalFileOut] = Field(default_factory=list)


class MedicalRecordAccessLogOut(BaseModel):
    """Audit trail item shown to patients under 'who accessed my records'."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    record_id: uuid.UUID
    record_title: str | None = None
    file_id: uuid.UUID | None
    accessor_user_id: uuid.UUID
    accessor_email: str | None = None
    accessor_role: str | None = None
    action: AccessLogAction
    ip_address: str | None
    accessed_at: datetime


class DoctorPatientListItemOut(BaseModel):
    """Patient summary row for authorized doctors."""

    patient_id: uuid.UUID
    full_name: str
    gender: str | None
    blood_group: str | None
    last_appointment_at: datetime | None


class DoctorPatientAllergyOut(BaseModel):
    """Allergy item shown in doctor's authorized patient summary."""

    allergen: str
    reaction: str | None
    severity: str | None


class DoctorPatientSummaryOut(BaseModel):
    """Clinical summary for a doctor with an authorized relationship to the patient."""

    patient_id: uuid.UUID
    full_name: str
    date_of_birth: date | None
    gender: str | None
    blood_group: str | None
    medical_history_summary: str | None
    allergies: list[DoctorPatientAllergyOut]
    consultation_count: int
    prescription_count: int
    accessible_records: list[MedicalRecordOut]
