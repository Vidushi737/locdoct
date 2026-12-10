"""Phase 4 independent chamber CRUD, ownership, and PostGIS geo-search tests."""

import os
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app
from app.modules.chambers.geocoding import PhotonGeocodingClient, haversine_km
from app.modules.chambers.overpass import OverpassClinicClient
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


async def test_zero_cost_location_photon_metadata_haversine_and_filters(
    chambers_app: object,
) -> None:
    """Verify Photon caching/degradation, registration coords, Haversine radii, and filters."""
    calls = 0

    def _mock_photon_handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if request.url.path.rstrip("/").endswith("/api"):
            return httpx.Response(
                200,
                json={
                    "features": [
                        {
                            "geometry": {"coordinates": [77.6408, 12.9784]},
                            "properties": {
                                "osm_type": "N",
                                "osm_id": 123456,
                                "name": "100 Feet Road Clinic",
                                "street": "100 Feet Road",
                                "district": "Indiranagar",
                                "city": "Bengaluru",
                                "state": "Karnataka",
                                "postcode": "560038",
                                "country": "India",
                            },
                        }
                    ]
                },
            )
        if request.url.path.endswith("/reverse"):
            return httpx.Response(
                200,
                json={
                    "features": [
                        {
                            "geometry": {"coordinates": [77.6408, 12.9784]},
                            "properties": {
                                "osm_type": "W",
                                "osm_id": 999,
                                "district": "Indiranagar",
                                "city": "Bengaluru",
                                "state": "Karnataka",
                                "postcode": "560038",
                                "country": "India",
                            },
                        }
                    ]
                },
            )
        return httpx.Response(404)

    mock_client = PhotonGeocodingClient(
        base_url="https://photon.test",
        min_interval_seconds=0.0,
        cache_ttl_seconds=600,
        transport=httpx.MockTransport(_mock_photon_handler),
    )
    chambers_app.state.photon_client = mock_client  # type: ignore[attr-defined]

    # Haversine formula sanity check (~3.8-4.1 km from MG Road to Indiranagar)
    dist = haversine_km(12.9756, 77.6066, 12.9784, 77.6408)
    assert 3.5 <= dist <= 4.0

    transport = ASGITransport(app=chambers_app)  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Photon forward search + caching + reverse geocode
        s1 = await client.get("/api/v1/location/search", params={"q": "Indiranagar", "limit": 5})
        assert s1.status_code == 200, s1.text
        assert s1.json()["cached"] is False
        assert s1.json()["items"][0]["locality"] == "Indiranagar"
        assert s1.json()["items"][0]["osm_place_id"] == "N:123456"

        s2 = await client.get("/api/v1/location/search", params={"q": "Indiranagar", "limit": 5})
        assert s2.status_code == 200
        assert s2.json()["cached"] is True
        assert calls == 1

        rev = await client.get(
            "/api/v1/location/reverse-geocode", params={"lat": 12.9784, "lng": 77.6408}
        )
        assert rev.status_code == 200
        assert rev.json()["place"]["city"] == "Bengaluru"

        # 2. Register Doctor A WITH real clinic coordinates & metadata
        reg_with_coords = await client.post(
            "/api/v1/auth/register/doctor",
            json={
                "email": "doc.pinned@example.com",
                "phone": "+919844400001",
                "password": "Password123",
                "full_name": "Dr. Kavya Rao",
                "specialization": "Pediatrics",
                "registration_number": "KMC-77889",
                "clinic_name": "Indiranagar Kids Clinic",
                "clinic_address": "100 Feet Road, Indiranagar",
                "clinic_formatted_address": "100 Feet Road Clinic, Indiranagar, Bengaluru",
                "clinic_locality": "Indiranagar",
                "clinic_city": "Bengaluru",
                "clinic_state": "Karnataka",
                "clinic_postal_code": "560038",
                "clinic_country": "India",
                "clinic_lat": 12.9784,
                "clinic_lng": 77.6408,
                "clinic_osm_place_id": "N:123456",
            },
        )
        assert reg_with_coords.status_code == 201, reg_with_coords.text
        doc_a_token = reg_with_coords.json()["access_token"]

        # Register Doctor B WITHOUT clinic coordinates (must be excluded from distance search)
        reg_no_coords = await client.post(
            "/api/v1/auth/register/doctor",
            json={
                "email": "doc.unpinned@example.com",
                "phone": "+919844400002",
                "password": "Password123",
                "full_name": "Dr. Rohan Verma",
                "specialization": "Pediatrics",
                "registration_number": "KMC-77890",
                "clinic_name": "Manual Unpinned Clinic",
                "clinic_address": "MG Road",
                "clinic_city": "Bengaluru",
            },
        )
        assert reg_no_coords.status_code == 201, reg_no_coords.text

        # Confirm persisted metadata & coordinates on Doctor A's chamber
        doc_a_chambers = await client.get(
            "/api/v1/chambers",
            headers={"Authorization": f"Bearer {doc_a_token}"},
        )
        assert doc_a_chambers.status_code == 200
        ch_a = doc_a_chambers.json()[0]
        assert ch_a["locality"] == "Indiranagar"
        assert ch_a["state"] == "Karnataka"
        assert ch_a["country"] == "India"
        assert ch_a["osm_place_id"] == "N:123456"

        # Partial update on Doctor A's chamber never wipes existing location fields or coords
        partial_update = await client.put(
            f"/api/v1/chambers/{ch_a['id']}",
            headers={"Authorization": f"Bearer {doc_a_token}"},
            json={"consultation_fee": "800.00", "formatted_address": "  "},
        )
        assert partial_update.status_code == 200
        updated_ch_a = partial_update.json()
        assert updated_ch_a["locality"] == "Indiranagar"
        assert updated_ch_a["formatted_address"] == "100 Feet Road Clinic, Indiranagar, Bengaluru"
        assert pytest.approx(updated_ch_a["lat"], abs=1e-4) == 12.9784

        # Add a Monday schedule + future open slot for Doctor A
        sched_resp = await client.post(
            f"/api/v1/chambers/{ch_a['id']}/schedules",
            headers={"Authorization": f"Bearer {doc_a_token}"},
            json={
                "weekday": 0,
                "open_time": "09:00",
                "close_time": "12:00",
                "is_active": True,
                "breaks": [],
            },
        )
        assert sched_resp.status_code == 201, sched_resp.text

        days_until_monday = (7 - datetime.now(UTC).weekday()) % 7 or 7
        next_monday = (datetime.now(UTC) + timedelta(days=days_until_monday)).replace(
            hour=4, minute=0, second=0, microsecond=0
        )
        slot_end = next_monday + timedelta(minutes=15)
        open_slot_resp = await client.post(
            f"/api/v1/chambers/{ch_a['id']}/slots/open",
            headers={"Authorization": f"Bearer {doc_a_token}"},
            json={
                "slot_start": next_monday.isoformat(),
                "slot_end": slot_end.isoformat(),
            },
        )
        assert open_slot_resp.status_code == 200, open_slot_resp.text

        # 3. Distance radii: 2 km misses (~3.7 km away), 5 km hits ONLY A (excludes unpinned B)
        r2 = await client.get(
            "/api/v1/doctors/search",
            params={"lat": 12.9756, "lng": 77.6066, "radius_km": 2},
        )
        assert r2.status_code == 200
        assert r2.json()["total"] == 0

        r5 = await client.get(
            "/api/v1/doctors/search",
            params={"lat": 12.9756, "lng": 77.6066, "radius_km": 5, "consultation_day": 0},
        )
        assert r5.status_code == 200
        assert r5.json()["total"] == 1
        assert r5.json()["items"][0]["full_name"] == "Dr. Kavya Rao"
        assert r5.json()["items"][0]["next_available_slot"] is not None

        # Non-geo city search still finds both doctors, sorted by name
        city_all = await client.get(
            "/api/v1/doctors/search",
            params={"city": "Bengaluru", "sort": "name"},
        )
        assert city_all.status_code == 200
        assert [i["full_name"] for i in city_all.json()["items"]] == [
            "Dr. Kavya Rao",
            "Dr. Rohan Verma",
        ]

        # 4. Photon failure degrades gracefully (200 with degraded=True, empty items, no 500)
        failing_client = PhotonGeocodingClient(
            base_url="https://photon.down",
            min_interval_seconds=0.0,
            transport=httpx.MockTransport(lambda _req: httpx.Response(503)),
        )
        chambers_app.state.photon_client = failing_client  # type: ignore[attr-defined]
        degraded_resp = await client.get("/api/v1/location/search", params={"q": "Koramangala"})
        assert degraded_resp.status_code == 200
        assert degraded_resp.json()["degraded"] is True
        assert degraded_resp.json()["items"] == []


async def test_overpass_external_clinics_and_availability_time_filters(
    chambers_app: object,
) -> None:
    overpass_payload = {
        "elements": [
            {
                "type": "node",
                "id": 9001,
                "lat": 12.9720,
                "lon": 77.5950,
                "tags": {
                    "name": "Bengaluru Neighborhood Clinic",
                    "amenity": "clinic",
                    "healthcare:speciality": "general",
                    "addr:street": "MG Road",
                    "addr:city": "Bengaluru",
                    "phone": "+918022223333",
                    "opening_hours": "Mo-Sa 09:00-18:00",
                },
            },
            {
                "type": "way",
                "id": 9002,
                "center": {"lat": 12.9750, "lon": 77.6000},
                "tags": {
                    "name": "Minimal Unmapped Practice",
                    "healthcare": "doctor",
                },
            },
        ]
    }
    mock_overpass = OverpassClinicClient(
        base_url="https://overpass.mock/api/interpreter",
        min_interval_seconds=0.0,
        transport=httpx.MockTransport(
            lambda _req: httpx.Response(200, json=overpass_payload)
        ),
    )
    chambers_app.state.overpass_client = mock_overpass  # type: ignore[attr-defined]

    transport = ASGITransport(app=chambers_app)  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        ext_resp = await client.get(
            "/api/v1/location/external-clinics",
            params={"lat": 12.9716, "lng": 77.5946, "radius_km": 5},
        )
        assert ext_resp.status_code == 200
        ext_data = ext_resp.json()
        assert ext_data["degraded"] is False
        assert len(ext_data["items"]) == 2
        first, second = ext_data["items"][0], ext_data["items"][1]
        assert first["registered"] is False
        assert first["notice"] == "Not registered on LocDoct"
        assert first["phone"] == "+918022223333"
        assert second["registered"] is False
        assert second["notice"] == "Not registered on LocDoct"
        assert second["phone"] is None
        assert second["specialty"] is None

        # Failing Overpass degrades gracefully without 500
        chambers_app.state.overpass_client = OverpassClinicClient(  # type: ignore[attr-defined]
            base_url="https://overpass.down",
            min_interval_seconds=0.0,
            transport=httpx.MockTransport(lambda _req: httpx.Response(503)),
        )
        ext_down = await client.get(
            "/api/v1/location/external-clinics",
            params={"lat": 12.9800, "lng": 77.6100, "radius_km": 5},
        )
        assert ext_down.status_code == 200
        assert ext_down.json()["degraded"] is True
        assert ext_down.json()["items"] == []

        # Doctor search supports availability_window & time_of_day filters + qualifications
        doc_token = await _register(
            client, "doctor", "doc.time@example.com", "+919855500001", "Dr. Morning Star"
        )
        qual_resp = await client.post(
            "/api/v1/doctors/me/qualifications",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={"degree": "MBBS, MD Medicine", "institution": "AIIMS", "completion_year": 2016},
        )
        assert qual_resp.status_code == 201

        ch = await _create_chamber(
            client,
            doc_token,
            name="Sunrise Chamber",
            city="Bengaluru",
            lat=12.9722,
            lng=77.5955,
            fee="700.00",
        )
        # Morning-only schedule Mon-Sun 08:00..11:30
        batch_resp = await client.post(
            f"/api/v1/chambers/{ch['id']}/schedules/batch",
            headers={"Authorization": f"Bearer {doc_token}"},
            json={
                "weekdays": [0, 1, 2, 3, 4, 5, 6],
                "open_time": "08:00",
                "close_time": "11:30",
                "is_active": True,
                "breaks": [],
            },
        )
        assert batch_resp.status_code == 201

        morning_hit = await client.get(
            "/api/v1/doctors/search",
            params={
                "lat": 12.9716,
                "lng": 77.5946,
                "radius_km": 5,
                "availability_window": "week",
                "time_of_day": "morning",
            },
        )
        assert morning_hit.status_code == 200
        assert morning_hit.json()["total"] == 1
        doc_item = morning_hit.json()["items"][0]
        assert doc_item["qualifications"] == ["MBBS, MD Medicine"]
        assert doc_item["next_available_slot"] is not None

        evening_miss = await client.get(
            "/api/v1/doctors/search",
            params={
                "lat": 12.9716,
                "lng": 77.5946,
                "radius_km": 5,
                "availability_window": "week",
                "time_of_day": "evening",
            },
        )
        assert evening_miss.status_code == 200
        assert evening_miss.json()["total"] == 0
