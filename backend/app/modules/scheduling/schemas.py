"""Pydantic schemas for chamber schedules, breaks, leaves, slots, and availability."""

import uuid
from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class BreakCreate(BaseModel):
    start_time: time
    end_time: time
    label: str | None = Field(default=None, max_length=80)

    @model_validator(mode="after")
    def validate_range(self) -> "BreakCreate":
        if self.end_time <= self.start_time:
            raise ValueError("Break end_time must be after start_time.")
        return self


class BreakOut(BaseModel):
    id: uuid.UUID
    schedule_id: uuid.UUID
    start_time: time
    end_time: time
    label: str | None


class ScheduleCreate(BaseModel):
    weekday: int = Field(ge=0, le=6)
    open_time: time
    close_time: time
    slot_duration_override_minutes: int | None = Field(default=None, ge=5, le=240)
    is_active: bool = True
    breaks: list[BreakCreate] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_times_and_breaks(self) -> "ScheduleCreate":
        if self.close_time <= self.open_time:
            raise ValueError("close_time must be after open_time.")
        for brk in self.breaks:
            if brk.start_time < self.open_time or brk.end_time > self.close_time:
                raise ValueError("Breaks must fall within the schedule open_time and close_time.")
        return self


class ScheduleUpdate(BaseModel):
    weekday: int | None = Field(default=None, ge=0, le=6)
    open_time: time | None = None
    close_time: time | None = None
    slot_duration_override_minutes: int | None = Field(default=None, ge=5, le=240)
    is_active: bool | None = None


class ScheduleOut(BaseModel):
    id: uuid.UUID
    chamber_id: uuid.UUID
    weekday: int
    open_time: time
    close_time: time
    slot_duration_override_minutes: int | None
    is_active: bool
    created_at: datetime
    breaks: list[BreakOut]


class LeaveCreate(BaseModel):
    chamber_id: uuid.UUID | None = None
    start_date: date
    end_date: date
    reason: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_dates(self) -> "LeaveCreate":
        if self.end_date < self.start_date:
            raise ValueError("end_date cannot precede start_date.")
        return self


class LeaveOut(BaseModel):
    id: uuid.UUID
    doctor_id: uuid.UUID
    chamber_id: uuid.UUID | None
    start_date: date
    end_date: date
    reason: str | None
    created_at: datetime


class SlotToggleRequest(BaseModel):
    slot_start: datetime
    slot_end: datetime

    @model_validator(mode="after")
    def validate_slot_range(self) -> "SlotToggleRequest":
        if self.slot_end <= self.slot_start:
            raise ValueError("slot_end must be after slot_start.")
        return self


class SlotOut(BaseModel):
    id: uuid.UUID
    chamber_id: uuid.UUID
    slot_start: datetime
    slot_end: datetime
    status: Literal["OPEN", "CLOSED", "BOOKED"]
    updated_at: datetime


class AvailabilitySlotOut(BaseModel):
    slot_id: uuid.UUID | None
    slot_start: datetime
    slot_end: datetime
    local_start: str
    local_end: str
    status: Literal["AVAILABLE", "CLOSED", "BOOKED"]


class AvailabilityDayOut(BaseModel):
    date: date
    weekday: int
    is_on_leave: bool
    slots: list[AvailabilitySlotOut]


class ChamberAvailabilityOut(BaseModel):
    chamber_id: uuid.UUID
    timezone: str
    slot_duration_minutes: int
    days: list[AvailabilityDayOut]


class BatchScheduleCreate(BaseModel):
    weekdays: list[int] = Field(min_length=1, max_length=7)
    open_time: time
    close_time: time
    slot_duration_override_minutes: int | None = Field(default=None, ge=5, le=240)
    is_active: bool = True
    breaks: list[BreakCreate] = Field(default_factory=list)
    replace_existing_for_weekdays: bool = False

    @model_validator(mode="after")
    def validate_batch(self) -> "BatchScheduleCreate":
        if not self.weekdays:
            raise ValueError("Select at least one weekday.")
        for wd in self.weekdays:
            if wd < 0 or wd > 6:
                raise ValueError("Weekdays must be between 0 (Monday) and 6 (Sunday).")
        if self.close_time <= self.open_time:
            raise ValueError("close_time must be after open_time.")
        for brk in self.breaks:
            if brk.start_time < self.open_time or brk.end_time > self.close_time:
                raise ValueError("Breaks must fall within open_time and close_time.")
        return self


class DateOverrideCreate(BaseModel):
    override_date: date
    is_available: bool = True
    open_time: time | None = None
    close_time: time | None = None
    slot_duration_override_minutes: int | None = Field(default=None, ge=5, le=240)
    breaks: list[BreakCreate] = Field(default_factory=list)
    reason: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_override(self) -> "DateOverrideCreate":
        if self.is_available:
            if self.open_time is None or self.close_time is None:
                raise ValueError(
                    "open_time and close_time are required for special working hours."
                )
            if self.close_time <= self.open_time:
                raise ValueError("close_time must be after open_time.")
            for brk in self.breaks:
                if brk.start_time < self.open_time or brk.end_time > self.close_time:
                    raise ValueError("Breaks must fall within open_time and close_time.")
        return self


class DateOverrideOut(BaseModel):
    id: uuid.UUID
    chamber_id: uuid.UUID
    override_date: date
    is_available: bool
    open_time: time | None
    close_time: time | None
    slot_duration_override_minutes: int | None
    breaks: list[BreakCreate]
    reason: str | None
    created_at: datetime
    updated_at: datetime
