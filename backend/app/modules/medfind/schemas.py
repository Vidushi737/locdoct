"""Pydantic v2 schemas for MedFind discovery, freshness labels, and enquiries."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

FreshnessLabel = Literal["RECENTLY_CONFIRMED", "STALE", "UNAVAILABLE", "UNKNOWN"]
ReservationChannel = Literal["NONE", "PHONE_ONLY", "API", "EMAIL_VERIFIED"]
EnquiryStatus = Literal[
    "SENT", "ACKNOWLEDGED", "CONFIRMED_AVAILABLE", "UNAVAILABLE", "EXPIRED"
]


class MedicineCategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str


class MedicineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    category_id: uuid.UUID | None
    brand_name: str
    generic_name: str
    strength: str | None
    dosage_form: str | None
    manufacturer: str | None
    requires_prescription: bool
    schedule_class: str | None


class PharmacySummaryOut(BaseModel):
    id: uuid.UUID
    name: str
    address: str
    city: str | None
    lat: float
    lng: float
    phone: str | None
    hours: dict[str, Any]
    verification_status: str
    reservation_channel: ReservationChannel
    distance_km: float | None = None


class MedicineAvailabilityRowOut(BaseModel):
    """Availability row representing server-classified freshness honestly."""

    pharmacy: PharmacySummaryOut
    medicine_id: uuid.UUID
    freshness: FreshnessLabel
    quantity: int | None = None
    price: Decimal | None = None
    source: str | None = None
    last_confirmed_at: datetime | None = None
    freshness_notice: str


class SameGenericInfoOut(BaseModel):
    """Informational same-generic products (explicitly non-substituting)."""

    id: uuid.UUID
    brand_name: str
    generic_name: str
    strength: str | None
    dosage_form: str | None
    requires_prescription: bool
    informational_note: str = (
        "Same active generic ingredient shown for informational reference only; "
        "consult your prescribing doctor before changing medicines."
    )


class MedicineAvailabilityResponse(BaseModel):
    medicine: MedicineOut
    availability: list[MedicineAvailabilityRowOut]
    same_generic_options: list[SameGenericInfoOut] = Field(default_factory=list)


class NearbyPharmacyOut(BaseModel):
    pharmacy: PharmacySummaryOut
    freshness: FreshnessLabel | None = None
    price: Decimal | None = None
    last_confirmed_at: datetime | None = None


class MedicineEnquiryCreateRequest(BaseModel):
    pharmacy_id: uuid.UUID
    medicine_id: uuid.UUID
    prescription_id: uuid.UUID | None = None
    requested_quantity: int = Field(default=1, ge=1, le=100)
    notes: str | None = Field(default=None, max_length=1000)


class MedicineEnquiryOut(BaseModel):
    id: uuid.UUID
    patient_id: uuid.UUID
    pharmacy_id: uuid.UUID
    pharmacy_name: str | None = None
    pharmacy_phone: str | None = None
    medicine_id: uuid.UUID
    medicine_name: str | None = None
    prescription_id: uuid.UUID | None
    requested_quantity: int
    status: EnquiryStatus
    notes: str | None
    has_reservation: bool = False
    created_at: datetime
    updated_at: datetime
