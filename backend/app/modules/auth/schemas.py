"""Pydantic v2 request and response schemas for authentication."""

import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import UserRole

_PHONE_RE = re.compile(r"^\+?[0-9]{8,15}$")


def _normalize_phone_number(value: str) -> str:
    cleaned = re.sub(r"[\s\-()]", "", value.strip())
    if not _PHONE_RE.match(cleaned):
        raise ValueError("Phone number must contain 8 to 15 digits (optional leading '+').")
    return cleaned


def _normalize_full_name(value: str) -> str:
    cleaned = " ".join(value.strip().split())
    if len(cleaned) < 2:
        raise ValueError("Full name must be at least 2 characters.")
    return cleaned


def _validate_password_strength(value: str) -> str:
    if len(value) < 8 or len(value) > 128:
        raise ValueError("Password must be between 8 and 128 characters.")
    if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError("Password must include at least one letter and one digit.")
    return value


class RegisterRequest(BaseModel):
    """Registration payload shared by Patient and Doctor onboarding step 1."""

    email: EmailStr
    phone: str = Field(min_length=8, max_length=20)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str) -> str:
        return _normalize_phone_number(value)

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return _normalize_full_name(value)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _validate_password_strength(value)


class DoctorRegisterRequest(RegisterRequest):
    """Doctor registration payload with optional practice and clinic bootstrap fields."""

    specialization: str | None = Field(default=None, max_length=120)
    registration_number: str | None = Field(default=None, max_length=100)
    clinic_name: str | None = Field(default=None, max_length=160)
    clinic_address: str | None = Field(default=None, max_length=240)
    clinic_formatted_address: str | None = Field(default=None, max_length=320)
    clinic_locality: str | None = Field(default=None, max_length=120)
    clinic_city: str | None = Field(default=None, max_length=100)
    clinic_state: str | None = Field(default=None, max_length=100)
    clinic_postal_code: str | None = Field(default=None, max_length=24)
    clinic_country: str | None = Field(default=None, max_length=100)
    clinic_lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    clinic_lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    clinic_osm_place_id: str | None = Field(default=None, max_length=160)


class LoginRequest(BaseModel):
    """Email + password authentication request."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ForgotPasswordRequest(BaseModel):
    """Password reset request (never reveals whether email exists)."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ResetPasswordRequest(BaseModel):
    """Complete password reset using a single-use token."""

    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _validate_password_strength(value)


class VerifyEmailRequest(BaseModel):
    """Verify email address using a single-use token."""

    token: str = Field(min_length=10, max_length=256)


class NeonExchangeRequest(BaseModel):
    """Exchange a Neon Auth JWT for a LOCDOCT session and role-scoped profile."""

    neon_token: str = Field(min_length=16, max_length=8192)
    role: UserRole | None = None
    phone: str | None = Field(default=None, min_length=8, max_length=20)
    full_name: str | None = Field(default=None, min_length=2, max_length=160)

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str | None) -> str | None:
        return _normalize_phone_number(value) if value is not None else None

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str | None) -> str | None:
        return _normalize_full_name(value) if value is not None else None


class UserOut(BaseModel):
    """Authenticated user representation returned by /auth endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    phone: str
    role: UserRole
    is_active: bool
    email_verified_at: datetime | None
    created_at: datetime


class AuthResponse(BaseModel):
    """Access token + user profile payload (refresh token set in HttpOnly cookie)."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserOut


class MessageResponse(BaseModel):
    """Generic status message response."""

    message: str
