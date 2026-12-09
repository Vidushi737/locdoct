"""Phase 8 MedFind search, freshness boundaries, channel enforcement, and honesty tests."""

import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app
from app.modules.medfind.models import (
    Inventory,
    Medicine,
    MedicineCategory,
    MedicineEnquiry,
    Reservation,
)
from app.modules.medfind.service import classify_freshness, create_pharmacy_record

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for Phase 8 MedFind tests.",
)


def test_freshness_classification_boundaries() -> None:
    now = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)
    label_ok, _ = classify_freshness(
        quantity=5,
        last_confirmed_at=now - timedelta(hours=24),
        now=now,
        fresh_window_hours=24,
    )
    assert label_ok == "RECENTLY_CONFIRMED"

    label_stale, msg_stale = classify_freshness(
        quantity=5,
        last_confirmed_at=now - timedelta(hours=24, seconds=1),
        now=now,
        fresh_window_hours=24,
    )
    assert label_stale == "STALE"
    assert "stale" in msg_stale.lower()

    label_zero, _ = classify_freshness(
        quantity=0,
        last_confirmed_at=now - timedelta(minutes=10),
        now=now,
        fresh_window_hours=24,
    )
    assert label_zero == "UNAVAILABLE"

    label_unknown, _ = classify_freshness(
        quantity=None,
        last_confirmed_at=None,
        now=now,
        fresh_window_hours=24,
    )
    assert label_unknown == "UNKNOWN"


@pytest.fixture
async def medfind_app(tmp_path: Path) -> AsyncIterator[object]:
    assert TEST_DATABASE_URL is not None
    assert TEST_REDIS_URL is not None

    settings = Settings(
        app_name="LOCDOCT",
        app_env="test",
        debug=False,
        log_level="WARNING",
        database_url=TEST_DATABASE_URL,
        redis_url=TEST_REDIS_URL,
        jwt_secret_key="test-jwt-secret-key-with-at-least-32-chars-ok",
        local_storage_path=str(tmp_path / "private_storage"),
    )

    engine = create_async_engine(TEST_DATABASE_URL)
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "TRUNCATE TABLE reservations, medicine_enquiries, inventory_updates, "
                "medicine_batches, inventory, pharmacies, medicines, medicine_categories, "
                "idempotency_keys, audit_logs, user_sessions, patients, doctors, users "
                "RESTART IDENTITY CASCADE"
            )
        )
    await engine.dispose()

    redis_clean = Redis.from_url(TEST_REDIS_URL)
    await redis_clean.flushdb()
    await redis_clean.aclose()

    app = create_app(settings)
    async with app.router.lifespan_context(app):
        yield app


async def test_medfind_search_nearby_and_honest_enquiries(medfind_app: object) -> None:
    now = datetime.now(UTC)
    async with medfind_app.state.session_factory() as db:
        cat = MedicineCategory(name="Antibiotics (Test)", slug="antibiotics-test")
        db.add(cat)
        await db.flush()

        med_otc = Medicine(
            category_id=cat.id,
            brand_name="Crocin Advance",
            generic_name="Paracetamol",
            strength="500mg",
            dosage_form="Tablet",
            requires_prescription=False,
        )
        med_generic_alt = Medicine(
            category_id=cat.id,
            brand_name="Dolo 500",
            generic_name="Paracetamol",
            strength="500mg",
            dosage_form="Tablet",
            requires_prescription=False,
        )
        med_rx = Medicine(
            category_id=cat.id,
            brand_name="Augmentin Duo",
            generic_name="Amoxicillin + Clavulanic Acid",
            strength="625mg",
            dosage_form="Tablet",
            requires_prescription=True,
            schedule_class="Schedule H",
        )
        db.add_all([med_otc, med_generic_alt, med_rx])
        await db.flush()

        pharm_api = create_pharmacy_record(
            name="Digital Pharmacy",
            address="10 Health St",
            city="Bengaluru",
            lat=12.9716,
            lng=77.5946,
            phone="+918000000001",
            reservation_channel="API",
        )
        pharm_phone = create_pharmacy_record(
            name="Corner Chemist",
            address="20 Main Rd",
            city="Bengaluru",
            lat=12.9750,
            lng=77.5990,
            phone="+918000000002",
            reservation_channel="PHONE_ONLY",
        )
        db.add_all([pharm_api, pharm_phone])
        await db.flush()

        db.add_all(
            [
                Inventory(
                    pharmacy_id=pharm_api.id,
                    medicine_id=med_otc.id,
                    quantity=15,
                    price=Decimal("30.00"),
                    source="VERIFIED_IMPORT",
                    last_confirmed_at=now - timedelta(hours=1),
                ),
                Inventory(
                    pharmacy_id=pharm_phone.id,
                    medicine_id=med_otc.id,
                    quantity=8,
                    price=Decimal("25.00"),
                    source="VERIFIED_IMPORT",
                    last_confirmed_at=now - timedelta(days=5),
                ),
                Inventory(
                    pharmacy_id=pharm_api.id,
                    medicine_id=med_rx.id,
                    quantity=10,
                    price=Decimal("190.00"),
                    source="PARTNER_API",
                    last_confirmed_at=now - timedelta(hours=2),
                ),
            ]
        )
        await db.commit()
        otc_id = med_otc.id
        rx_med_id = med_rx.id
        api_pharm_id = pharm_api.id
        phone_pharm_id = pharm_phone.id

    async with AsyncClient(
        transport=ASGITransport(app=medfind_app), base_url="http://test"
    ) as client:
        # Fuzzy search supports typos & anonymous read
        search = await client.get("/api/v1/medfind/medicines/search", params={"q": "Paracetmol"})
        assert search.status_code == 200
        names = [m["brand_name"] for m in search.json()]
        assert "Crocin Advance" in names

        # Availability returns server freshness & same-generic info (never auto-substitution)
        avail = await client.get(f"/api/v1/medfind/medicines/{otc_id}/availability")
        assert avail.status_code == 200
        by_pharm = {row["pharmacy"]["id"]: row for row in avail.json()["availability"]}
        assert by_pharm[str(api_pharm_id)]["freshness"] == "RECENTLY_CONFIRMED"
        assert by_pharm[str(api_pharm_id)]["quantity"] == 15
        assert by_pharm[str(phone_pharm_id)]["freshness"] == "STALE"
        assert by_pharm[str(phone_pharm_id)]["quantity"] is None
        assert avail.json()["same_generic_options"][0]["brand_name"] == "Dolo 500"

        # Nearby pharmacies sort by price cleanly
        nearby = await client.get(
            "/api/v1/medfind/pharmacies/nearby",
            params={
                "lat": 12.9716,
                "lng": 77.5946,
                "radius_km": 10,
                "medicine_id": str(otc_id),
                "sort": "price",
            },
        )
        assert nearby.status_code == 200
        assert nearby.json()[0]["pharmacy"]["id"] == str(phone_pharm_id)

        # Register patient
        pat = await client.post(
            "/api/v1/auth/register/patient",
            json={
                "email": "med.pat@example.com",
                "phone": "+919333333301",
                "password": "Password123",
                "full_name": "Med Patient",
            },
        )
        pat_token = pat.json()["access_token"]

        # PHONE_ONLY pharmacy blocks enquiry with 422 NO_SUPPORTED_CHANNEL + contact info
        blocked = await client.post(
            "/api/v1/medfind/enquiries",
            headers={"Authorization": f"Bearer {pat_token}", "Idempotency-Key": "enq-1"},
            json={"pharmacy_id": str(phone_pharm_id), "medicine_id": str(otc_id)},
        )
        assert blocked.status_code == 422
        assert blocked.json()["error"]["code"] == "NO_SUPPORTED_CHANNEL"
        assert blocked.json()["error"]["details"]["phone"] == "+918000000002"

        # Regulated medicine blocked without valid prescription
        rx_blocked = await client.post(
            "/api/v1/medfind/enquiries",
            headers={"Authorization": f"Bearer {pat_token}", "Idempotency-Key": "enq-rx-1"},
            json={"pharmacy_id": str(api_pharm_id), "medicine_id": str(rx_med_id)},
        )
        assert rx_blocked.status_code == 422
        assert rx_blocked.json()["error"]["code"] == "PRESCRIPTION_REQUIRED"

        # API-enabled pharmacy enquiry succeeds honestly with SENT and no fake Reservation row
        sent = await client.post(
            "/api/v1/medfind/enquiries",
            headers={"Authorization": f"Bearer {pat_token}", "Idempotency-Key": "enq-2"},
            json={
                "pharmacy_id": str(api_pharm_id),
                "medicine_id": str(otc_id),
                "requested_quantity": 2,
            },
        )
        assert sent.status_code == 201
        assert sent.json()["status"] == "SENT"
        assert sent.json()["has_reservation"] is False

    async with medfind_app.state.session_factory() as db:
        enqs = (await db.execute(select(MedicineEnquiry))).scalars().all()
        assert len(enqs) == 1
        reservations = (await db.execute(select(Reservation))).scalars().all()
        assert len(reservations) == 0
