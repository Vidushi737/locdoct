"""Business logic for independent doctor chamber management."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError
from app.db.types import extract_lat_expr, extract_lng_expr, point_geog
from app.modules.auth.models import User
from app.modules.chambers.geocoding import GeocodingProvider
from app.modules.chambers.models import Chamber
from app.modules.chambers.schemas import (
    ChamberCreate,
    ChamberOut,
    ChamberPublicOut,
    ChamberUpdate,
)
from app.modules.doctors.models import Doctor


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


def _chamber_with_coords_query() -> Select[Any]:
    return select(
        Chamber,
        extract_lat_expr(Chamber.location).label("lat"),
        extract_lng_expr(Chamber.location).label("lng"),
    )


def _to_chamber_out(chamber: Chamber, lat: float, lng: float) -> ChamberOut:
    return ChamberOut(
        id=chamber.id,
        doctor_id=chamber.doctor_id,
        name=chamber.name,
        address_line1=chamber.address_line1,
        address_line2=chamber.address_line2,
        city=chamber.city,
        postal_code=chamber.postal_code,
        lat=lat,
        lng=lng,
        phone=chamber.phone,
        consultation_fee=chamber.consultation_fee,
        currency=chamber.currency,
        timezone=chamber.timezone,
        slot_duration_minutes=chamber.slot_duration_minutes,
        notes=chamber.notes,
        is_active=chamber.is_active,
        created_at=chamber.created_at,
        updated_at=chamber.updated_at,
    )


def _to_chamber_public_out(chamber: Chamber, lat: float, lng: float) -> ChamberPublicOut:
    return ChamberPublicOut(
        id=chamber.id,
        name=chamber.name,
        address_line1=chamber.address_line1,
        address_line2=chamber.address_line2,
        city=chamber.city,
        postal_code=chamber.postal_code,
        lat=lat,
        lng=lng,
        phone=chamber.phone,
        consultation_fee=chamber.consultation_fee,
        currency=chamber.currency,
        timezone=chamber.timezone,
        slot_duration_minutes=chamber.slot_duration_minutes,
        notes=chamber.notes,
        is_active=chamber.is_active,
    )


async def _get_doctor_by_user_or_404(db: AsyncSession, user: User) -> Doctor:
    doctor = (
        await db.execute(
            select(Doctor).where(Doctor.user_id == user.id, Doctor.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if doctor is None:
        raise NotFoundError(code="DOCTOR_NOT_FOUND", message="Doctor profile not found.")
    return doctor


async def _get_owned_chamber_row(
    db: AsyncSession, *, doctor_id: uuid.UUID, chamber_id: uuid.UUID
) -> tuple[Chamber, float, float]:
    row = (
        await db.execute(
            _chamber_with_coords_query().where(
                Chamber.id == chamber_id,
                Chamber.deleted_at.is_(None),
            )
        )
    ).first()
    if row is None:
        raise NotFoundError(code="CHAMBER_NOT_FOUND", message="Chamber not found.")
    chamber: Chamber = row[0]
    if chamber.doctor_id != doctor_id:
        raise ForbiddenError(
            code="NOT_OWNER",
            message="You do not have permission to access or modify this chamber.",
        )
    return chamber, float(row[1]), float(row[2])


async def create_chamber(
    db: AsyncSession,
    *,
    user: User,
    payload: ChamberCreate,
    geocoding_provider: GeocodingProvider,
) -> ChamberOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    lat, lng = await geocoding_provider.resolve_coordinates(
        address_line1=payload.address_line1.strip(),
        city=payload.city.strip(),
        postal_code=payload.postal_code.strip(),
        lat=payload.lat,
        lng=payload.lng,
    )
    chamber = Chamber(
        doctor_id=doctor.id,
        name=payload.name.strip(),
        address_line1=payload.address_line1.strip(),
        address_line2=_strip_optional(payload.address_line2),
        city=payload.city.strip(),
        postal_code=payload.postal_code.strip(),
        location=point_geog(lat, lng),
        phone=payload.phone.strip(),
        consultation_fee=payload.consultation_fee,
        currency=payload.currency,
        timezone=payload.timezone,
        slot_duration_minutes=payload.slot_duration_minutes,
        notes=_strip_optional(payload.notes),
        is_active=payload.is_active,
    )
    db.add(chamber)
    await db.commit()
    created_chamber, created_lat, created_lng = await _get_owned_chamber_row(
        db, doctor_id=doctor.id, chamber_id=chamber.id
    )
    return _to_chamber_out(created_chamber, created_lat, created_lng)


async def list_my_chambers(db: AsyncSession, *, user: User) -> list[ChamberOut]:
    doctor = await _get_doctor_by_user_or_404(db, user)
    rows = (
        await db.execute(
            _chamber_with_coords_query()
            .where(Chamber.doctor_id == doctor.id, Chamber.deleted_at.is_(None))
            .order_by(Chamber.created_at.asc())
        )
    ).all()
    return [_to_chamber_out(row[0], float(row[1]), float(row[2])) for row in rows]


async def get_my_chamber(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID
) -> ChamberOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    chamber, lat, lng = await _get_owned_chamber_row(
        db, doctor_id=doctor.id, chamber_id=chamber_id
    )
    return _to_chamber_out(chamber, lat, lng)


async def update_my_chamber(
    db: AsyncSession,
    *,
    user: User,
    chamber_id: uuid.UUID,
    payload: ChamberUpdate,
    geocoding_provider: GeocodingProvider,
) -> ChamberOut:
    doctor = await _get_doctor_by_user_or_404(db, user)
    chamber, _, _ = await _get_owned_chamber_row(
        db, doctor_id=doctor.id, chamber_id=chamber_id
    )

    if payload.name is not None:
        chamber.name = payload.name.strip()
    if payload.address_line1 is not None:
        chamber.address_line1 = payload.address_line1.strip()
    if "address_line2" in payload.model_fields_set:
        chamber.address_line2 = _strip_optional(payload.address_line2)
    if payload.city is not None:
        chamber.city = payload.city.strip()
    if payload.postal_code is not None:
        chamber.postal_code = payload.postal_code.strip()
    if payload.phone is not None:
        chamber.phone = payload.phone.strip()
    if payload.consultation_fee is not None:
        chamber.consultation_fee = payload.consultation_fee
    if payload.currency is not None:
        chamber.currency = payload.currency
    if payload.timezone is not None:
        chamber.timezone = payload.timezone
    if payload.slot_duration_minutes is not None:
        chamber.slot_duration_minutes = payload.slot_duration_minutes
    if "notes" in payload.model_fields_set:
        chamber.notes = _strip_optional(payload.notes)
    if payload.is_active is not None:
        chamber.is_active = payload.is_active

    if payload.lat is not None and payload.lng is not None:
        lat, lng = await geocoding_provider.resolve_coordinates(
            address_line1=chamber.address_line1,
            city=chamber.city,
            postal_code=chamber.postal_code,
            lat=payload.lat,
            lng=payload.lng,
        )
        chamber.location = point_geog(lat, lng)

    chamber.updated_at = _utcnow()
    await db.commit()
    updated_chamber, updated_lat, updated_lng = await _get_owned_chamber_row(
        db, doctor_id=doctor.id, chamber_id=chamber.id
    )
    return _to_chamber_out(updated_chamber, updated_lat, updated_lng)


async def delete_my_chamber(
    db: AsyncSession, *, user: User, chamber_id: uuid.UUID
) -> None:
    doctor = await _get_doctor_by_user_or_404(db, user)
    chamber, _, _ = await _get_owned_chamber_row(
        db, doctor_id=doctor.id, chamber_id=chamber_id
    )
    now = _utcnow()
    chamber.deleted_at = now
    chamber.is_active = False
    chamber.updated_at = now
    await db.commit()


async def list_public_chambers_by_doctor_ids(
    db: AsyncSession, *, doctor_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[ChamberPublicOut]]:
    """Batch fetch active, non-deleted chambers grouped by doctor_id."""
    if not doctor_ids:
        return {}
    rows = (
        await db.execute(
            _chamber_with_coords_query()
            .where(
                Chamber.doctor_id.in_(doctor_ids),
                Chamber.deleted_at.is_(None),
                Chamber.is_active.is_(True),
            )
            .order_by(Chamber.created_at.asc())
        )
    ).all()
    grouped: dict[uuid.UUID, list[ChamberPublicOut]] = {doc_id: [] for doc_id in doctor_ids}
    for row in rows:
        chamber: Chamber = row[0]
        grouped.setdefault(chamber.doctor_id, []).append(
            _to_chamber_public_out(chamber, float(row[1]), float(row[2]))
        )
    return grouped
