"""MedFind business logic: fuzzy medicine search, freshness classification, and enquiries."""

import hashlib
import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any, Literal, Protocol

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError, UnprocessableEntityError
from app.db.idempotency import IdempotencyKey
from app.db.system_settings import SystemSetting
from app.db.types import (
    extract_lat_expr,
    extract_lng_expr,
    point_geog,
    st_distance_meters,
    st_dwithin_meters,
)
from app.modules.audit.service import record_audit_log
from app.modules.auth.models import User
from app.modules.medfind.models import (
    Inventory,
    InventoryUpdate,
    Medicine,
    MedicineCategory,
    MedicineEnquiry,
    Pharmacy,
    Reservation,
)
from app.modules.medfind.schemas import (
    FreshnessLabel,
    MedicineAvailabilityResponse,
    MedicineAvailabilityRowOut,
    MedicineEnquiryCreateRequest,
    MedicineEnquiryOut,
    MedicineOut,
    NearbyPharmacyOut,
    PharmacySummaryOut,
    SameGenericInfoOut,
)
from app.modules.notifications.outbox import enqueue_outbox_event
from app.modules.patients.models import Patient
from app.modules.prescriptions.models import Prescription


class PartnerInventoryAdapter(Protocol):
    """Interface for future external pharmacy stock/enquiry APIs (no pharmacy accounts)."""

    async def submit_enquiry(
        self,
        *,
        pharmacy: Pharmacy,
        medicine: Medicine,
        requested_quantity: int,
    ) -> str: ...


class DefaultEnquiryDispatcher:
    """Marks enquiries SENT over verified email/API without fabricating a reservation."""

    async def submit_enquiry(
        self,
        *,
        pharmacy: Pharmacy,
        medicine: Medicine,
        requested_quantity: int,
    ) -> str:
        return "SENT"


@dataclass(frozen=True)
class InventoryImportRow:
    """Validated record consumed by CLI verified CSV/JSON inventory importer."""

    pharmacy_id: uuid.UUID
    medicine_id: uuid.UUID
    quantity: int
    price: Decimal
    source: Literal["VERIFIED_IMPORT", "PLATFORM_UPDATE", "PARTNER_API"] = "VERIFIED_IMPORT"
    confirmed_at: datetime | None = None
    notes: str | None = None


def classify_freshness(
    *,
    quantity: int | None,
    last_confirmed_at: datetime | None,
    now: datetime,
    fresh_window_hours: int,
) -> tuple[FreshnessLabel, str]:
    """Classify inventory honestly without ever claiming 'in stock' for stale/unknown rows."""
    if quantity is None or last_confirmed_at is None:
        return "UNKNOWN", "No confirmed inventory record yet. Contact pharmacy directly."
    if quantity <= 0:
        return (
            "UNAVAILABLE",
            f"Reported out of stock as of {last_confirmed_at.strftime('%Y-%m-%d %H:%M UTC')}.",
        )
    if (now - last_confirmed_at) <= timedelta(hours=fresh_window_hours):
        return (
            "RECENTLY_CONFIRMED",
            f"Last confirmed {last_confirmed_at.strftime('%Y-%m-%d %H:%M UTC')}.",
        )
    return (
        "STALE",
        f"Last confirmed on {last_confirmed_at.strftime('%Y-%m-%d')} "
        "(stale — confirm before visiting).",
    )


DEFAULT_FRESH_WINDOW_HOURS = 24


def _coerce_fresh_window_hours(value: object) -> int | None:
    """Normalize a JSONB setting into a positive hour count.

    PostgreSQL keeps the seeded value as the JSON string ``"24"`` and may store
    later updates as JSON numbers, so accept both representations. Booleans are
    rejected even though ``bool`` is a subclass of ``int`` in Python.
    """
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        hours = value
    elif isinstance(value, float):
        if not value.is_integer():
            return None
        hours = int(value)
    elif isinstance(value, str):
        try:
            hours = int(value.strip())
        except ValueError:
            return None
    else:
        return None
    return hours if hours > 0 else None


async def _get_fresh_window_hours(db: AsyncSession) -> int:
    row = (
        await db.execute(
            select(SystemSetting.value).where(
                SystemSetting.key == "inventory_fresh_window_hours"
            )
        )
    ).scalar_one_or_none()
    parsed = _coerce_fresh_window_hours(row)
    return parsed if parsed is not None else DEFAULT_FRESH_WINDOW_HOURS


def _pharmacy_to_out(
    pharmacy: Pharmacy,
    *,
    lat: float,
    lng: float,
    distance_m: float | None = None,
) -> PharmacySummaryOut:
    return PharmacySummaryOut(
        id=pharmacy.id,
        name=pharmacy.name,
        address=pharmacy.address,
        city=pharmacy.city,
        lat=float(lat),
        lng=float(lng),
        phone=pharmacy.phone,
        hours=dict(pharmacy.hours or {}),
        verification_status=pharmacy.verification_status,
        reservation_channel=pharmacy.reservation_channel,  # type: ignore[arg-type]
        distance_km=round(float(distance_m) / 1000.0, 2) if distance_m is not None else None,
    )


async def search_medicines(
    db: AsyncSession,
    *,
    q: str | None = None,
    strength: str | None = None,
    dosage_form: str | None = None,
    category: str | None = None,
    limit: int = 30,
) -> list[MedicineOut]:
    """Fuzzy brand + generic medicine search powered by PostgreSQL pg_trgm/ILIKE."""
    stmt = select(Medicine).outerjoin(
        MedicineCategory, MedicineCategory.id == Medicine.category_id
    )
    if q and q.strip():
        needle = q.strip()
        pattern = f"%{needle}%"
        stmt = stmt.where(
            or_(
                Medicine.brand_name.ilike(pattern),
                Medicine.generic_name.ilike(pattern),
                func.similarity(Medicine.brand_name, needle) > 0.2,
                func.similarity(Medicine.generic_name, needle) > 0.2,
            )
        )
        stmt = stmt.order_by(
            func.greatest(
                func.similarity(Medicine.brand_name, needle),
                func.similarity(Medicine.generic_name, needle),
            ).desc(),
            Medicine.brand_name.asc(),
        )
    else:
        stmt = stmt.order_by(Medicine.brand_name.asc())

    if strength and strength.strip():
        stmt = stmt.where(Medicine.strength.ilike(f"%{strength.strip()}%"))
    if dosage_form and dosage_form.strip():
        stmt = stmt.where(Medicine.dosage_form.ilike(f"%{dosage_form.strip()}%"))
    if category and category.strip():
        stmt = stmt.where(MedicineCategory.slug == category.strip().lower())

    rows = (await db.execute(stmt.limit(min(max(limit, 1), 100)))).scalars().all()
    return [MedicineOut.model_validate(m) for m in rows]


async def get_medicine_availability(
    db: AsyncSession,
    *,
    medicine_id: uuid.UUID,
    lat: float | None = None,
    lng: float | None = None,
    radius_km: float = 25.0,
) -> MedicineAvailabilityResponse:
    """Return pharmacy availability with honest server-computed freshness + same-generic info."""
    medicine = (
        await db.execute(select(Medicine).where(Medicine.id == medicine_id))
    ).scalar_one_or_none()
    if medicine is None:
        raise NotFoundError(code="MEDICINE_NOT_FOUND", message="Medicine not found.")

    fresh_hours = await _get_fresh_window_hours(db)
    now = datetime.now(UTC)

    lat_col = extract_lat_expr(Pharmacy.location).label("lat")
    lng_col = extract_lng_expr(Pharmacy.location).label("lng")

    if lat is not None and lng is not None:
        dist_col = st_distance_meters(Pharmacy.location, lat=lat, lng=lng).label("distance_m")
        stmt = (
            select(Pharmacy, Inventory, lat_col, lng_col, dist_col)
            .outerjoin(
                Inventory,
                (Inventory.pharmacy_id == Pharmacy.id) & (Inventory.medicine_id == medicine.id),
            )
            .where(
                st_dwithin_meters(Pharmacy.location, lat=lat, lng=lng, meters=radius_km * 1000.0)
            )
            .order_by(dist_col.asc())
        )
    else:
        stmt = (
            select(Pharmacy, Inventory, lat_col, lng_col)
            .outerjoin(
                Inventory,
                (Inventory.pharmacy_id == Pharmacy.id) & (Inventory.medicine_id == medicine.id),
            )
            .order_by(Pharmacy.name.asc())
        )

    rows = (await db.execute(stmt)).all()
    availability: list[MedicineAvailabilityRowOut] = []
    for row in rows:
        if lat is not None and lng is not None:
            pharmacy, inv, p_lat, p_lng, dist_m = row
        else:
            pharmacy, inv, p_lat, p_lng = row
            dist_m = None

        qty = inv.quantity if inv is not None else None
        confirmed_at = inv.last_confirmed_at if inv is not None else None
        freshness, notice = classify_freshness(
            quantity=qty,
            last_confirmed_at=confirmed_at,
            now=now,
            fresh_window_hours=fresh_hours,
        )
        price_val = (
            inv.price
            if inv is not None and freshness in ("RECENTLY_CONFIRMED", "STALE")
            else None
        )
        availability.append(
            MedicineAvailabilityRowOut(
                pharmacy=_pharmacy_to_out(pharmacy, lat=p_lat, lng=p_lng, distance_m=dist_m),
                medicine_id=medicine.id,
                freshness=freshness,
                quantity=qty if freshness == "RECENTLY_CONFIRMED" else None,
                price=price_val,
                source=inv.source if inv is not None else None,
                last_confirmed_at=confirmed_at,
                freshness_notice=notice,
            )
        )

    same_generic = (
        await db.execute(
            select(Medicine)
            .where(
                func.lower(Medicine.generic_name) == medicine.generic_name.lower(),
                Medicine.id != medicine.id,
            )
            .order_by(Medicine.brand_name.asc())
            .limit(10)
        )
    ).scalars().all()

    return MedicineAvailabilityResponse(
        medicine=MedicineOut.model_validate(medicine),
        availability=availability,
        same_generic_options=[
            SameGenericInfoOut(
                id=opt.id,
                brand_name=opt.brand_name,
                generic_name=opt.generic_name,
                strength=opt.strength,
                dosage_form=opt.dosage_form,
                requires_prescription=opt.requires_prescription,
            )
            for opt in same_generic
        ],
    )


async def find_nearby_pharmacies(
    db: AsyncSession,
    *,
    lat: float,
    lng: float,
    radius_km: float = 10.0,
    medicine_id: uuid.UUID | None = None,
    sort: Literal["distance", "price"] = "distance",
) -> list[NearbyPharmacyOut]:
    """PostGIS nearby pharmacy search ordered by distance or price."""
    fresh_hours = await _get_fresh_window_hours(db)
    now = datetime.now(UTC)
    lat_col = extract_lat_expr(Pharmacy.location).label("lat")
    lng_col = extract_lng_expr(Pharmacy.location).label("lng")
    dist_col = st_distance_meters(Pharmacy.location, lat=lat, lng=lng).label("distance_m")

    if medicine_id is not None:
        stmt = (
            select(Pharmacy, Inventory, lat_col, lng_col, dist_col)
            .outerjoin(
                Inventory,
                (Inventory.pharmacy_id == Pharmacy.id) & (Inventory.medicine_id == medicine_id),
            )
            .where(
                st_dwithin_meters(Pharmacy.location, lat=lat, lng=lng, meters=radius_km * 1000.0)
            )
        )
        if sort == "price":
            stmt = stmt.order_by(Inventory.price.asc().nulls_last(), dist_col.asc())
        else:
            stmt = stmt.order_by(dist_col.asc())
        rows = (await db.execute(stmt)).all()
        results: list[NearbyPharmacyOut] = []
        for pharmacy, inv, p_lat, p_lng, dist_m in rows:
            freshness: FreshnessLabel = "UNKNOWN"
            if inv is not None:
                freshness, _ = classify_freshness(
                    quantity=inv.quantity,
                    last_confirmed_at=inv.last_confirmed_at,
                    now=now,
                    fresh_window_hours=fresh_hours,
                )
            results.append(
                NearbyPharmacyOut(
                    pharmacy=_pharmacy_to_out(pharmacy, lat=p_lat, lng=p_lng, distance_m=dist_m),
                    freshness=freshness,
                    price=inv.price if inv is not None else None,
                    last_confirmed_at=inv.last_confirmed_at if inv is not None else None,
                )
            )
        return results

    rows_plain = (
        await db.execute(
            select(Pharmacy, lat_col, lng_col, dist_col)
            .where(
                st_dwithin_meters(Pharmacy.location, lat=lat, lng=lng, meters=radius_km * 1000.0)
            )
            .order_by(dist_col.asc())
        )
    ).all()
    return [
        NearbyPharmacyOut(
            pharmacy=_pharmacy_to_out(pharmacy, lat=p_lat, lng=p_lng, distance_m=dist_m),
        )
        for pharmacy, p_lat, p_lng, dist_m in rows_plain
    ]


async def create_medicine_enquiry(
    db: AsyncSession,
    *,
    user: User,
    payload: MedicineEnquiryCreateRequest,
    idempotency_key: str | None,
    dispatcher: PartnerInventoryAdapter | None,
    ip_address: str | None,
) -> MedicineEnquiryOut:
    """Create a patient medicine enquiry only when pharmacy supports digital enquiries."""
    patient = (
        await db.execute(
            select(Patient).where(Patient.user_id == user.id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None:
        raise NotFoundError(code="PATIENT_PROFILE_NOT_FOUND", message="Patient profile not found.")

    endpoint_tag = "POST /medfind/enquiries"
    req_hash = hashlib.sha256(
        json.dumps(payload.model_dump(mode="json"), sort_keys=True).encode("utf-8")
    ).hexdigest()
    if idempotency_key:
        idem = (
            await db.execute(
                select(IdempotencyKey).where(
                    IdempotencyKey.user_id == user.id,
                    IdempotencyKey.endpoint == endpoint_tag,
                    IdempotencyKey.key == idempotency_key,
                )
            )
        ).scalar_one_or_none()
        if idem is not None:
            if idem.request_hash != req_hash:
                raise ConflictError(
                    code="IDEMPOTENCY_KEY_REUSED",
                    message="Idempotency-Key cannot be reused with a different request payload.",
                )
            return MedicineEnquiryOut.model_validate(idem.response_body)

    pharmacy = (
        await db.execute(select(Pharmacy).where(Pharmacy.id == payload.pharmacy_id))
    ).scalar_one_or_none()
    if pharmacy is None:
        raise NotFoundError(code="PHARMACY_NOT_FOUND", message="Pharmacy not found.")

    if pharmacy.reservation_channel not in ("API", "EMAIL_VERIFIED"):
        raise UnprocessableEntityError(
            code="NO_SUPPORTED_CHANNEL",
            message="This pharmacy does not accept digital enquiries. Please contact directly.",
            details={
                "pharmacy_id": str(pharmacy.id),
                "name": pharmacy.name,
                "phone": pharmacy.phone,
                "address": pharmacy.address,
                "hours": pharmacy.hours,
                "reservation_channel": pharmacy.reservation_channel,
            },
        )

    medicine = (
        await db.execute(select(Medicine).where(Medicine.id == payload.medicine_id))
    ).scalar_one_or_none()
    if medicine is None:
        raise NotFoundError(code="MEDICINE_NOT_FOUND", message="Medicine not found.")

    if medicine.requires_prescription:
        if payload.prescription_id is None:
            raise UnprocessableEntityError(
                code="PRESCRIPTION_REQUIRED",
                message="This scheduled medicine requires an issued prescription reference.",
            )
        rx = (
            await db.execute(
                select(Prescription).where(Prescription.id == payload.prescription_id)
            )
        ).scalar_one_or_none()
        if (
            rx is None
            or rx.patient_id != patient.id
            or rx.status not in ("ISSUED", "AMENDED")
        ):
            raise UnprocessableEntityError(
                code="INVALID_PRESCRIPTION_REFERENCE",
                message="A valid issued prescription belonging to you is required.",
            )

    active_dispatcher = dispatcher or DefaultEnquiryDispatcher()
    enquiry_status = await active_dispatcher.submit_enquiry(
        pharmacy=pharmacy,
        medicine=medicine,
        requested_quantity=payload.requested_quantity,
    )
    if enquiry_status not in ("SENT", "ACKNOWLEDGED", "CONFIRMED_AVAILABLE", "UNAVAILABLE"):
        raise ConflictError(code="ENQUIRY_FAILED", message="Failed to dispatch enquiry.")

    enquiry = MedicineEnquiry(
        patient_id=patient.id,
        pharmacy_id=pharmacy.id,
        medicine_id=medicine.id,
        prescription_id=payload.prescription_id,
        requested_quantity=payload.requested_quantity,
        status=enquiry_status,
        idempotency_key=idempotency_key,
        notes=payload.notes,
    )
    db.add(enquiry)
    await db.flush()

    enqueue_outbox_event(
        db,
        event_type="MedicineEnquirySent",
        idempotency_key=f"enquiry:{enquiry.id}:sent",
        payload={
            "enquiry_id": str(enquiry.id),
            "patient_id": str(patient.id),
            "patient_user_id": str(user.id),
            "pharmacy_name": pharmacy.name,
            "medicine_name": medicine.brand_name,
        },
    )
    await record_audit_log(
        db,
        action="MEDFIND_ENQUIRY_CREATED",
        resource_type="medicine_enquiry",
        actor_user_id=user.id,
        resource_id=enquiry.id,
        metadata={"pharmacy_id": str(pharmacy.id), "medicine_id": str(medicine.id)},
        ip_address=ip_address,
    )

    out = MedicineEnquiryOut(
        id=enquiry.id,
        patient_id=enquiry.patient_id,
        pharmacy_id=enquiry.pharmacy_id,
        pharmacy_name=pharmacy.name,
        pharmacy_phone=pharmacy.phone,
        medicine_id=enquiry.medicine_id,
        medicine_name=medicine.brand_name,
        prescription_id=enquiry.prescription_id,
        requested_quantity=enquiry.requested_quantity,
        status=enquiry.status,  # type: ignore[arg-type]
        notes=enquiry.notes,
        has_reservation=False,
        created_at=enquiry.created_at,
        updated_at=enquiry.updated_at,
    )
    if idempotency_key:
        db.add(
            IdempotencyKey(
                user_id=user.id,
                endpoint=endpoint_tag,
                key=idempotency_key,
                request_hash=req_hash,
                response_status=201,
                response_body=out.model_dump(mode="json"),
                expires_at=datetime.now(UTC) + timedelta(hours=24),
            )
        )
    await db.commit()
    return out


async def list_patient_enquiries(
    db: AsyncSession, *, user: User
) -> list[MedicineEnquiryOut]:
    patient = (
        await db.execute(
            select(Patient).where(Patient.user_id == user.id, Patient.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if patient is None:
        raise NotFoundError(code="PATIENT_PROFILE_NOT_FOUND", message="Patient profile not found.")

    stmt = (
        select(MedicineEnquiry, Pharmacy, Medicine, Reservation.id)
        .join(Pharmacy, Pharmacy.id == MedicineEnquiry.pharmacy_id)
        .join(Medicine, Medicine.id == MedicineEnquiry.medicine_id)
        .outerjoin(Reservation, Reservation.enquiry_id == MedicineEnquiry.id)
        .where(MedicineEnquiry.patient_id == patient.id)
        .order_by(MedicineEnquiry.created_at.desc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        MedicineEnquiryOut(
            id=enq.id,
            patient_id=enq.patient_id,
            pharmacy_id=enq.pharmacy_id,
            pharmacy_name=pharm.name,
            pharmacy_phone=pharm.phone,
            medicine_id=enq.medicine_id,
            medicine_name=med.brand_name,
            prescription_id=enq.prescription_id,
            requested_quantity=enq.requested_quantity,
            status=enq.status,  # type: ignore[arg-type]
            notes=enq.notes,
            has_reservation=res_id is not None,
            created_at=enq.created_at,
            updated_at=enq.updated_at,
        )
        for enq, pharm, med, res_id in rows
    ]


async def get_patient_enquiry(
    db: AsyncSession, *, user: User, enquiry_id: uuid.UUID
) -> MedicineEnquiryOut:
    enquiries = await list_patient_enquiries(db, user=user)
    for item in enquiries:
        if item.id == enquiry_id:
            return item
    raise NotFoundError(code="ENQUIRY_NOT_FOUND", message="Medicine enquiry not found.")


async def import_medfind_inventory(
    db: AsyncSession, *, rows: list[InventoryImportRow]
) -> int:
    """Import verified inventory entries and append inventory_updates audit records."""
    updated_count = 0
    now = datetime.now(UTC)
    for row in rows:
        existing = (
            await db.execute(
                select(Inventory).where(
                    Inventory.pharmacy_id == row.pharmacy_id,
                    Inventory.medicine_id == row.medicine_id,
                )
            )
        ).scalar_one_or_none()
        prev_qty: int | None = None
        if existing is None:
            inv = Inventory(
                pharmacy_id=row.pharmacy_id,
                medicine_id=row.medicine_id,
                quantity=max(0, row.quantity),
                price=row.price,
                source=row.source,
                last_confirmed_at=row.confirmed_at or now,
            )
            db.add(inv)
            await db.flush()
        else:
            prev_qty = existing.quantity
            existing.quantity = max(0, row.quantity)
            existing.price = row.price
            existing.source = row.source
            existing.last_confirmed_at = row.confirmed_at or now
            inv = existing

        db.add(
            InventoryUpdate(
                inventory_id=inv.id,
                previous_quantity=prev_qty,
                new_quantity=inv.quantity,
                source=row.source,
                notes=row.notes,
            )
        )
        updated_count += 1
    await db.commit()
    return updated_count


def create_pharmacy_record(
    *,
    name: str,
    address: str,
    city: str | None,
    lat: float,
    lng: float,
    phone: str | None = None,
    hours: dict[str, Any] | None = None,
    verification_status: str = "UNVERIFIED",
    reservation_channel: str = "NONE",
) -> Pharmacy:
    """Construct a Pharmacy ORM row with PostGIS WKT geography."""
    return Pharmacy(
        name=name,
        address=address,
        city=city,
        location=point_geog(lat=lat, lng=lng),
        phone=phone,
        hours=hours or {},
        verification_status=verification_status,
        reservation_channel=reservation_channel,
    )
