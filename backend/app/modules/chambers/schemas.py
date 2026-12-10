"""Pydantic schemas for independent clinic chambers."""

import uuid
from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator


def _validate_iana_timezone(value: str) -> str:
    cleaned = value.strip()
    try:
        ZoneInfo(cleaned)
    except ZoneInfoNotFoundError as exc:
        raise ValueError(f"Unknown IANA timezone: {value}") from exc
    return cleaned


def _validate_currency(value: str) -> str:
    cleaned = value.strip().upper()
    if len(cleaned) != 3 or not cleaned.isalpha():
        raise ValueError("Currency must be a 3-letter ISO code.")
    return cleaned


class ChamberCreate(BaseModel):
    """Create payload for an independent doctor chamber."""

    name: str = Field(min_length=2, max_length=160)
    address_line1: str = Field(min_length=3, max_length=240)
    address_line2: str | None = Field(default=None, max_length=240)
    city: str = Field(min_length=2, max_length=100)
    postal_code: str = Field(min_length=2, max_length=24)
    formatted_address: str | None = Field(default=None, max_length=320)
    locality: str | None = Field(default=None, max_length=120)
    state: str | None = Field(default=None, max_length=100)
    country: str | None = Field(default=None, max_length=100)
    osm_place_id: str | None = Field(default=None, max_length=160)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    phone: str = Field(min_length=5, max_length=32)
    consultation_fee: Decimal = Field(ge=Decimal("0"), max_digits=10, decimal_places=2)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    slot_duration_minutes: int = Field(default=15, ge=5, le=240)
    notes: str | None = Field(default=None, max_length=2000)
    is_active: bool = True

    @field_validator("currency")
    @classmethod
    def check_currency(cls, value: str) -> str:
        return _validate_currency(value)

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str) -> str:
        return _validate_iana_timezone(value)


class ChamberUpdate(BaseModel):
    """Update payload for an existing chamber owned by the authenticated doctor."""

    name: str | None = Field(default=None, min_length=2, max_length=160)
    address_line1: str | None = Field(default=None, min_length=3, max_length=240)
    address_line2: str | None = Field(default=None, max_length=240)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    postal_code: str | None = Field(default=None, min_length=2, max_length=24)
    formatted_address: str | None = Field(default=None, max_length=320)
    locality: str | None = Field(default=None, max_length=120)
    state: str | None = Field(default=None, max_length=100)
    country: str | None = Field(default=None, max_length=100)
    osm_place_id: str | None = Field(default=None, max_length=160)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    phone: str | None = Field(default=None, min_length=5, max_length=32)
    consultation_fee: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=10, decimal_places=2
    )
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    timezone: str | None = Field(default=None, max_length=64)
    slot_duration_minutes: int | None = Field(default=None, ge=5, le=240)
    notes: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None

    @field_validator("currency")
    @classmethod
    def check_currency(cls, value: str | None) -> str | None:
        return None if value is None else _validate_currency(value)

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str | None) -> str | None:
        return None if value is None else _validate_iana_timezone(value)

    @model_validator(mode="after")
    def validate_coordinate_pair(self) -> "ChamberUpdate":
        if (self.lat is None) != (self.lng is None):
            raise ValueError("Both lat and lng must be provided together when updating location.")
        return self


class ChamberOut(BaseModel):
    """Authenticated doctor-owned chamber response."""

    id: uuid.UUID
    doctor_id: uuid.UUID
    name: str
    address_line1: str
    address_line2: str | None
    city: str
    postal_code: str
    formatted_address: str | None = None
    locality: str | None = None
    state: str | None = None
    country: str | None = None
    osm_place_id: str | None = None
    lat: float | None = None
    lng: float | None = None
    phone: str
    consultation_fee: Decimal
    currency: str
    timezone: str
    slot_duration_minutes: int
    notes: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ChamberPublicOut(BaseModel):
    """Public chamber details shown on doctor profiles and search cards."""

    id: uuid.UUID
    name: str
    address_line1: str
    address_line2: str | None
    city: str
    postal_code: str
    formatted_address: str | None = None
    locality: str | None = None
    state: str | None = None
    country: str | None = None
    osm_place_id: str | None = None
    lat: float | None = None
    lng: float | None = None
    phone: str
    consultation_fee: Decimal
    currency: str
    timezone: str
    slot_duration_minutes: int
    notes: str | None
    is_active: bool


class LocationSuggestionOut(BaseModel):
    """Normalized OpenStreetMap/Photon autocomplete or reverse-geocoded place."""

    osm_place_id: str | None = None
    label: str
    formatted_address: str
    name: str | None = None
    street: str | None = None
    locality: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None
    country: str | None = None
    lat: float
    lng: float


class LocationSearchResponseOut(BaseModel):
    """Photon autocomplete response envelope with cache/degradation metadata."""

    items: list[LocationSuggestionOut]
    source: str = "photon"
    cached: bool = False
    degraded: bool = False
    attribution: str = "OpenStreetMap contributors via Photon"


class ReverseGeocodeOut(BaseModel):
    """Reverse-geocoded coordinate lookup response."""

    place: LocationSuggestionOut | None = None
    lat: float
    lng: float
    source: str = "photon"
    cached: bool = False
    degraded: bool = False
    attribution: str = "OpenStreetMap contributors via Photon"


class ExternalClinicOut(BaseModel):
    """External OSM mapped healthcare clinic/practice (never bookable via LocDoct)."""

    osm_id: str
    name: str
    category: str
    specialty: str | None = None
    address: str | None = None
    phone: str | None = None
    opening_hours: str | None = None
    lat: float
    lng: float
    distance_km: float | None = None
    registered: bool = False
    notice: str = "Not registered on LocDoct"


class ExternalClinicsResponseOut(BaseModel):
    """Response envelope for external OpenStreetMap clinic/doctor discovery."""

    items: list[ExternalClinicOut]
    source: str = "overpass"
    cached: bool = False
    degraded: bool = False
    attribution: str = "OpenStreetMap contributors via Overpass API"
