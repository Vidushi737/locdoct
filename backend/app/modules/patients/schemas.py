"""Pydantic schemas for patient profiles, location, allergies, and emergency contacts."""

import re
import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

_PHONE_RE = re.compile(r"^\+?[0-9]{8,15}$")
AllergySeverity = Literal["MILD", "MODERATE", "SEVERE"]


class PatientProfileUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    date_of_birth: date | None = None
    gender: str | None = Field(default=None, max_length=32)
    blood_group: str | None = Field(default=None, max_length=8)
    address_line1: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    medical_history_summary: str | None = Field(default=None, max_length=4000)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("date_of_birth")
    @classmethod
    def validate_dob(cls, value: date | None) -> date | None:
        if value is not None and value > date.today():
            raise ValueError("Date of birth cannot be in the future.")
        return value


class LocationUpdate(BaseModel):
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)


class LocationOut(BaseModel):
    lat: float
    lng: float


class AllergyIn(BaseModel):
    allergen: str = Field(min_length=1, max_length=160)
    reaction: str | None = Field(default=None, max_length=500)
    severity: AllergySeverity | None = None

    @field_validator("allergen")
    @classmethod
    def clean_allergen(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Allergen is required.")
        return cleaned


class AllergyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    allergen: str
    reaction: str | None
    severity: str | None
    created_at: datetime


class EmergencyContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    relationship: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=8, max_length=20)

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str) -> str:
        cleaned = re.sub(r"[\s\-()]", "", value.strip())
        if not _PHONE_RE.match(cleaned):
            raise ValueError("Phone number must contain 8 to 15 digits (optional leading '+').")
        return cleaned


class EmergencyContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    relationship: str
    phone: str
    created_at: datetime


class PatientProfileOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    full_name: str
    date_of_birth: date | None
    gender: str | None
    blood_group: str | None
    address_line1: str | None
    city: str | None
    postal_code: str | None
    lat: float | None
    lng: float | None
    medical_history_summary: str | None
    allergies: list[AllergyOut]
    emergency_contacts: list[EmergencyContactOut]
    created_at: datetime
    updated_at: datetime
