"""Pydantic schemas for appointments, lifecycle history, reschedules, and doctor dashboard."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

AppointmentStatus = Literal[
    "PENDING",
    "CONFIRMED",
    "REJECTED",
    "CANCELLED",
    "COMPLETED",
    "NO_SHOW",
]

RescheduleRequestStatus = Literal["PENDING", "APPROVED", "REJECTED", "CANCELLED"]


class AppointmentCreate(BaseModel):
    chamber_id: uuid.UUID
    slot_start: datetime
    slot_end: datetime
    reason: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def validate_slot_times(self) -> "AppointmentCreate":
        if self.slot_end <= self.slot_start:
            raise ValueError("slot_end must be after slot_start.")
        return self


class AppointmentReasonIn(BaseModel):
    reason: str | None = Field(default=None, max_length=1000)


class PatientRescheduleRequestIn(BaseModel):
    proposed_slot_start: datetime
    proposed_slot_end: datetime
    reason: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_slot_times(self) -> "PatientRescheduleRequestIn":
        if self.proposed_slot_end <= self.proposed_slot_start:
            raise ValueError("proposed_slot_end must be after proposed_slot_start.")
        return self


class DoctorRescheduleIn(BaseModel):
    new_slot_start: datetime
    new_slot_end: datetime
    reason: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_slot_times(self) -> "DoctorRescheduleIn":
        if self.new_slot_end <= self.new_slot_start:
            raise ValueError("new_slot_end must be after new_slot_start.")
        return self


class AppointmentStatusHistoryOut(BaseModel):
    id: uuid.UUID
    from_status: str | None
    to_status: str
    from_slot_start: datetime | None
    from_slot_end: datetime | None
    to_slot_start: datetime | None
    to_slot_end: datetime | None
    actor_user_id: uuid.UUID
    reason: str | None
    created_at: datetime


class RescheduleRequestOut(BaseModel):
    id: uuid.UUID
    appointment_id: uuid.UUID
    requested_by_user_id: uuid.UUID
    proposed_slot_start: datetime
    proposed_slot_end: datetime
    status: RescheduleRequestStatus
    reason: str | None
    created_at: datetime
    resolved_at: datetime | None


class AppointmentOut(BaseModel):
    id: uuid.UUID
    patient_id: uuid.UUID
    doctor_id: uuid.UUID
    chamber_id: uuid.UUID
    slot_id: uuid.UUID | None
    slot_start: datetime
    slot_end: datetime
    status: AppointmentStatus
    reason: str | None
    cancellation_reason: str | None
    doctor_notes: str | None = None
    expires_at: datetime | None = None
    chamber_name: str
    chamber_city: str
    chamber_timezone: str
    doctor_name: str
    doctor_specialization: str
    patient_name: str
    created_at: datetime
    updated_at: datetime


class AppointmentDetailOut(AppointmentOut):
    history: list[AppointmentStatusHistoryOut]
    reschedule_requests: list[RescheduleRequestOut]


class PaginatedAppointmentsOut(BaseModel):
    items: list[AppointmentOut]
    page: int
    limit: int
    total: int


class DoctorDashboardCountsOut(BaseModel):
    """Dashboard metrics (earnings intentionally omitted until a payments feature exists)."""

    today_count: int
    pending_count: int
    upcoming_count: int
    total_completed: int
    total_patients: int


class DoctorDashboardActivityOut(BaseModel):
    id: uuid.UUID
    appointment_id: uuid.UUID
    from_status: str | None
    to_status: str
    patient_name: str
    chamber_name: str
    reason: str | None
    created_at: datetime


class DoctorDashboardOut(BaseModel):
    today: list[AppointmentOut]
    pending: list[AppointmentOut]
    upcoming: list[AppointmentOut]
    counts: DoctorDashboardCountsOut
    recent_activity: list[DoctorDashboardActivityOut]


class AppointmentNoteIn(BaseModel):
    doctor_notes: str | None = Field(default=None, max_length=4000)


class DailyScheduleEntryOut(BaseModel):
    slot_start: datetime
    slot_end: datetime
    local_start: str
    local_end: str
    chamber_id: uuid.UUID
    chamber_name: str
    entry_status: Literal[
        "AVAILABLE",
        "CLOSED",
        "PENDING",
        "CONFIRMED",
        "COMPLETED",
        "CANCELLED",
        "REJECTED",
        "NO_SHOW",
    ]
    appointment: AppointmentOut | None = None


class DailyScheduleSummaryOut(BaseModel):
    date: date
    total_appointments: int
    confirmed_count: int
    pending_count: int
    completed_count: int
    cancelled_count: int
    available_slots_count: int


class DailyScheduleOut(BaseModel):
    date: date
    doctor_name: str
    chamber_id: uuid.UUID | None = None
    summary: DailyScheduleSummaryOut
    entries: list[DailyScheduleEntryOut]
