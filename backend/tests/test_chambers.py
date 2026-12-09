"""Phase 4 independent chamber CRUD, ownership, and PostGIS geo-search tests."""

import os
import uuid
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app
from app.modules.doctors.models import Doctor
from app.modules.doctors.verification import ManualOffPlatformProvider

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL or not TEST_REDIS_URL,
    reason="TEST_DATABASE_URL and TEST_REDIS_URL must be set for live DB/Redis chamber tests.",
)


@pytest.fixture
async def chambers_app(tmp_path: Path) -> AsyncIterator[object]:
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
                "TRUNCATE TABLE audit_logs, chambers, doctor_verification_documents, "
                "doctor_qualifications, patient_emergency_contacts, patient_allergies, "
                "user_sessions, patients, doctors, stored_files, users "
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


async def _register(
    client: AsyncClient, role: str, email: str, phone: str, full_name: str
) -> str:
    resp = await client.post(
        f"/api/v1/auth/register/{role}",
        json={
            "email": email,
            "phone": phone,
            "password": "Password123",
            "full_name": full_name,
        },
    )
    assert resp.status_code == 201, resp.text
    return str(resp.json()["access_token"])


async def _update_doctor_profile(
    client: AsyncClient,
    token: str,
    *,
    full_name: str,
    specialization: str,
    experience_years: int,
) -> str:
    resp = await client.put(
        "/api/v1/doctors/me",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "full_name": full_name,
            "specialization": specialization,
            "experience_years": experience_years,
            "registration_council": "Karnataka Medical Council",
        },
    )
    assert resp.status_code == 200, resp.text
    return str(resp.json()["id"])


async def _create_chamber(
    client: AsyncClient,
    token: str,
    *,
    name: str,
    city: str,
    lat: float,
    lng: float,
    fee: str,
    is_active: bool = True,
) -> dict[str, object]:
    resp = await client.post(
        "/api/v1/chambers",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": name,
            "address_line1": f"100 {name} Road",
            "city": city,
            "postal_code": "560038",
            "lat": lat,
            "lng": lng,
            "phone": "+919800000111",
            "consultation_fee": fee,
            "currency": "INR",
            "timezone": "Asia/Kolkata",
            "slot_duration_minutes": 15,
            "notes": "Bring prior reports.",
            "is_active": is_active,
        },
    )
    assert resp.status_code == 201, resp.text
    return dict(resp.json())


async def test_chamber_crud_validation_and_public_profile(chambers_app: object) -> None:
    transport = ASGITransport(app=chambers_app)  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        doc_token = await _register(
            client, "doctor", "dr.crud@example.com", "+919800000201", "Dr. Kavita Rao"
        )
        pat_token = await _register(
            client, "patient", "pat.crud@example.com", "+919800000202", "Rohan Das"
        )
        doctor_id = await _update_doctor_profile(
            client,
            doc_token,
            full_name="Dr. Kavita Rao",
            specialization="Pediatrics",
            experience_years=9,
        )

        # Unauthenticated and patient calls are rejected
        assert (await client.get("/api/v1/chambers")).status_code == 401
        assert (
            await client.post(
                "/api/v1/chambers",
                headers={"Authorization": f"Bearer {pat_token}"},
                json={},
            )
        ).status_code == 403

        # Missing coordinates triggers GeocodingProvider manual fallback error
        missing_coords = await client.post(
            "/api/v1/chambers",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "name": "No Coords Clinic",
                "address_line1": "12 Church St",
                "city": "Bengaluru",
                "postal_code": "560001",
                "phone": "+919800000111",
                "consultation_fee": "500.00",
            },
        )
        assert missing_coords.status_code == 400
        assert missing_coords.json()["error"]["code"] == "COORDINATES_REQUIRED"

        # Invalid IANA timezone is rejected
        bad_tz = await client.post(
            "/api/v1/chambers",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "name": "Bad TZ Clinic",
                "address_line1": "12 Church St",
                "city": "Bengaluru",
                "postal_code": "560001",
                "lat": 12.9756,
                "lng": 77.6066,
                "phone": "+919800000111",
                "consultation_fee": "500.00",
                "timezone": "Mars/Olympus",
            },
        )
        assert bad_tz.status_code == 422

        # Doctor creates two independent chambers
        ch1 = await _create_chamber(
            client,
            doc_token,
            name="Indiranagar Care",
            city="Bengaluru",
            lat=12.9784,
            lng=77.6408,
            fee="600.00",
        )
        ch2 = await _create_chamber(
            client,
            doc_token,
            name="Evening Annex",
            city="Bengaluru",
            lat=12.9352,
            lng=77.6245,
            fee="750.00",
            is_active=False,
        )
        assert ch1["lat"] == pytest.approx(12.9784, abs=1e-4)
        assert ch1["lng"] == pytest.approx(77.6408, abs=1e-4)

        listed = await client.get(
            "/api/v1/chambers", headers={"Authorization": f"Bearer {doc_token}"}
        )
        assert listed.status_code == 200
        assert [c["id"] for c in listed.json()] == [ch1["id"], ch2["id"]]

        # Public profile shows ONLY active chambers
        pub_before = await client.get(f"/api/v1/doctors/{doctor_id}")
        assert pub_before.status_code == 200
        assert [c["id"] for c in pub_before.json()["chambers"]] == [ch1["id"]]

        # Update chamber 1
        upd = await client.put(
            f"/api/v1/chambers/{ch1['id']}",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "name": "Indiranagar Heart Care",
                "consultation_fee": "650.00",
                "lat": 12.9790,
                "lng": 77.6412,
            },
        )
        assert upd.status_code == 200
        assert upd.json()["name"] == "Indiranagar Heart Care"
        assert upd.json()["consultation_fee"] == "650.00"
        assert upd.json()["lat"] == pytest.approx(12.9790, abs=1e-4)

        # Soft-delete chamber 1
        del_resp = await client.delete(
            f"/api/v1/chambers/{ch1['id']}",
            headers={"Authorization": f"Bearer {doc_token}"},
        )
        assert del_resp.status_code == 204
        assert (
            await client.get(
                f"/api/v1/chambers/{ch1['id']}",
                headers={"Authorization": f"Bearer {doc_token}"},
            )
        ).status_code == 404

        pub_after = await client.get(f"/api/v1/doctors/{doctor_id}")
        assert pub_after.status_code == 200
        assert pub_after.json()["chambers"] == []


async def test_chamber_ownership_isolation(chambers_app: object) -> None:
    transport = ASGITransport(app=chambers_app)  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        owner_token = await _register(
            client, "doctor", "owner@example.com", "+919800000301", "Dr. Owner"
        )
        other_token = await _register(
            client, "doctor", "other@example.com", "+919800000302", "Dr. Other"
        )

        chamber = await _create_chamber(
            client,
            owner_token,
            name="Private Practice",
            city="Pune",
            lat=18.5204,
            lng=73.8567,
            fee="550.00",
        )
        cid = chamber["id"]

        # Another doctor cannot read, update, or delete this chamber
        get_other = await client.get(
            f"/api/v1/chambers/{cid}", headers={"Authorization": f"Bearer {other_token}"}
        )
        assert get_other.status_code == 403
        assert get_other.json()["error"]["code"] == "NOT_OWNER"

        put_other = await client.put(
            f"/api/v1/chambers/{cid}",
            headers={"Authorization": f"Bearer {other_token}"},
            json={"name": "Hijacked Clinic"},
        )
        assert put_other.status_code == 403
        assert put_other.json()["error"]["code"] == "NOT_OWNER"

        del_other = await client.delete(
            f"/api/v1/chambers/{cid}", headers={"Authorization": f"Bearer {other_token}"}
        )
        assert del_other.status_code == 403
        assert del_other.json()["error"]["code"] == "NOT_OWNER"

        # Other doctor's list remains empty
        other_list = await client.get(
            "/api/v1/chambers", headers={"Authorization": f"Bearer {other_token}"}
        )
        assert other_list.status_code == 200
        assert other_list.json() == []


async def test_postgis_geo_search_filters_sorting_and_pagination(
    chambers_app: object,
) -> None:
    transport = ASGITransport(app=chambers_app)  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        priya_token = await _register(
            client, "doctor", "priya@example.com", "+919800000401", "Dr. Priya Nair"
        )
        arjun_token = await _register(
            client, "doctor", "arjun@example.com", "+919800000402", "Dr. Arjun Kulkarni"
        )
        meera_token = await _register(
            client, "doctor", "meera@example.com", "+919800000403", "Dr. Meera Iyer"
        )

        priya_id = await _update_doctor_profile(
            client,
            priya_token,
            full_name="Dr. Priya Nair",
            specialization="Cardiology",
            experience_years=12,
        )
        arjun_id = await _update_doctor_profile(
            client,
            arjun_token,
            full_name="Dr. Arjun Kulkarni",
            specialization="Cardiology",
            experience_years=5,
        )
        meera_id = await _update_doctor_profile(
            client,
            meera_token,
            full_name="Dr. Meera Iyer",
            specialization="Dermatology",
            experience_years=20,
        )

        # Verify Priya and Meera off-platform; leave Arjun PENDING
        async with chambers_app.state.session_factory() as db:  # type: ignore[attr-defined]
            provider = ManualOffPlatformProvider()
            for doc_id in (priya_id, meera_id):
                doc_row = (
                    await db.execute(select(Doctor).where(Doctor.id == uuid.UUID(doc_id)))
                ).scalar_one()
                await provider.approve(
                    db,
                    doctor=doc_row,
                    notes="Verified",
                    actor_label="pytest",
                )

        # Search origin: MG Road, Bengaluru (12.9756, 77.6066)
        await _create_chamber(
            client,
            priya_token,
            name="Indiranagar Heart Clinic",
            city="Bengaluru",
            lat=12.9784,
            lng=77.6408,  # ~3.7 km from MG Road
            fee="700.00",
        )
        await _create_chamber(
            client,
            priya_token,
            name="Whitefield Heart Hub",
            city="Bengaluru",
            lat=12.9698,
            lng=77.7500,  # ~15.6 km from MG Road
            fee="500.00",
        )
        await _create_chamber(
            client,
            arjun_token,
            name="Shivajinagar Heart Point",
            city="Bengaluru",
            lat=12.9857,
            lng=77.6057,  # ~1.1 km from MG Road
            fee="400.00",
        )
        await _create_chamber(
            client,
            arjun_token,
            name="MG Road Inactive Wing",
            city="Bengaluru",
            lat=12.9756,
            lng=77.6066,
            fee="300.00",
            is_active=False,
        )
        meera_deleted = await _create_chamber(
            client,
            meera_token,
            name="Deleted Central Skin Clinic",
            city="Bengaluru",
            lat=12.9756,
            lng=77.6066,
            fee="900.00",
        )
        del_resp = await client.delete(
            f"/api/v1/chambers/{meera_deleted['id']}",
            headers={"Authorization": f"Bearer {meera_token}"},
        )
        assert del_resp.status_code == 204

        await _create_chamber(
            client,
            meera_token,
            name="Mysuru Skin Care",
            city="Mysuru",
            lat=12.2958,
            lng=76.6394,  # ~129 km from MG Road
            fee="1200.00",
        )

        # 1. Radius boundary: 5 km around MG Road -> Arjun (~1.1 km) then Priya (~3.7 km)
        near = await client.get(
            "/api/v1/doctors/search",
            params={"lat": 12.9756, "lng": 77.6066, "radius_km": 5, "sort": "distance"},
        )
        assert near.status_code == 200
        near_body = near.json()
        assert near_body["total"] == 2
        assert [item["id"] for item in near_body["items"]] == [arjun_id, priya_id]
        # Never fakes availability in Phase 4
        assert all(item["next_available_slot"] is None for item in near_body["items"])
        # Inactive and out-of-radius chambers excluded
        assert [c["name"] for c in near_body["items"][0]["chambers"]] == [
            "Shivajinagar Heart Point"
        ]
        assert [c["name"] for c in near_body["items"][1]["chambers"]] == [
            "Indiranagar Heart Clinic"
        ]
        assert 0.5 < near_body["items"][0]["distance_km"] < 2.0
        assert 3.0 < near_body["items"][1]["distance_km"] < 5.0

        # 2. Larger radius (25 km) + verified_only skips Arjun and keeps Priya's chambers
        verified = await client.get(
            "/api/v1/doctors/search",
            params={
                "lat": 12.9756,
                "lng": 77.6066,
                "radius_km": 25,
                "verified_only": "true",
            },
        )
        assert verified.status_code == 200
        v_body = verified.json()
        assert v_body["total"] == 1
        assert v_body["items"][0]["id"] == priya_id
        assert [c["name"] for c in v_body["items"][0]["chambers"]] == [
            "Indiranagar Heart Clinic",
            "Whitefield Heart Hub",
        ]

        # 3. Fee filter excludes Arjun (400) and Priya Whitefield (500), keeps Indiranagar (700)
        fee_filtered = await client.get(
            "/api/v1/doctors/search",
            params={
                "lat": 12.9756,
                "lng": 77.6066,
                "radius_km": 25,
                "fee_min": "650",
                "fee_max": "1000",
            },
        )
        assert fee_filtered.status_code == 200
        f_body = fee_filtered.json()
        assert f_body["total"] == 1
        assert f_body["items"][0]["chambers"][0]["name"] == "Indiranagar Heart Clinic"

        # 4. Sorting by fee and experience + pagination across all doctors (no geo filter)
        by_fee_p1 = await client.get(
            "/api/v1/doctors/search",
            params={"sort": "fee", "page": 1, "limit": 2},
        )
        by_fee_p2 = await client.get(
            "/api/v1/doctors/search",
            params={"sort": "fee", "page": 2, "limit": 2},
        )
        assert by_fee_p1.status_code == 200
        assert by_fee_p2.status_code == 200
        assert by_fee_p1.json()["total"] == 3
        assert [i["id"] for i in by_fee_p1.json()["items"]] == [arjun_id, priya_id]
        assert [i["id"] for i in by_fee_p2.json()["items"]] == [meera_id]

        by_exp = await client.get(
            "/api/v1/doctors/search",
            params={"sort": "experience"},
        )
        assert [i["id"] for i in by_exp.json()["items"]] == [meera_id, priya_id, arjun_id]

        # 5. Keyword, specialization, city, pincode, and area filters
        derma = await client.get(
            "/api/v1/doctors/search",
            params={"specialization": "dermatology", "q": "Mysuru"},
        )
        assert derma.status_code == 200
        assert derma.json()["total"] == 1
        assert derma.json()["items"][0]["id"] == meera_id

        by_area = await client.get(
            "/api/v1/doctors/search",
            params={"city": "Bengaluru", "pincode": "560038", "area": "Indiranagar"},
        )
        assert by_area.status_code == 200
        assert by_area.json()["total"] == 1
        assert by_area.json()["items"][0]["id"] == priya_id
        assert [c["name"] for c in by_area.json()["items"][0]["chambers"]] == [
            "Indiranagar Heart Clinic"
        ]

        # 6. Coordinate pair & fee range validation errors
        bad_coords = await client.get("/api/v1/doctors/search", params={"lat": 12.97})
        assert bad_coords.status_code == 400
        assert bad_coords.json()["error"]["code"] == "INVALID_COORDINATES"

        bad_fee = await client.get(
            "/api/v1/doctors/search", params={"fee_min": "900", "fee_max": "500"}
        )
        assert bad_fee.status_code == 400
        assert bad_fee.json()["error"]["code"] == "INVALID_FEE_RANGE"
