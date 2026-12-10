"""Zero-cost OpenStreetMap Overpass API client for nearby unregistered local clinics."""

from __future__ import annotations

import asyncio
import math
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any

import httpx

from app.modules.chambers.geocoding import haversine_km


@dataclass(slots=True)
class ExternalOsmClinic:
    """Mapped local medical facility discovered from OpenStreetMap via Overpass."""

    osm_id: str
    name: str
    category: str
    specialty: str | None
    address: str | None
    phone: str | None
    opening_hours: str | None
    lat: float
    lng: float
    distance_km: float


def _clean_tag(tags: dict[str, Any], *keys: str) -> str | None:
    for key in keys:
        val = tags.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _build_osm_address(tags: dict[str, Any]) -> str | None:
    full = _clean_tag(tags, "addr:full")
    if full:
        return full
    parts = [
        _clean_tag(tags, "addr:housenumber"),
        _clean_tag(tags, "addr:street"),
        _clean_tag(tags, "addr:suburb", "addr:neighbourhood", "addr:district"),
        _clean_tag(tags, "addr:city", "addr:town", "addr:village"),
        _clean_tag(tags, "addr:state"),
        _clean_tag(tags, "addr:postcode"),
    ]
    cleaned = [p for p in parts if p]
    return ", ".join(cleaned) if cleaned else None


def parse_overpass_elements(
    elements: list[dict[str, Any]],
    *,
    origin_lat: float,
    origin_lng: float,
    radius_km: float,
    limit: int,
) -> list[ExternalOsmClinic]:
    """Parse Overpass elements into normalized external clinics sorted nearest-first."""
    clinics: list[ExternalOsmClinic] = []
    seen_ids: set[str] = set()

    for elem in elements:
        osm_type = elem.get("type")
        osm_num = elem.get("id")
        if not osm_type or osm_num is None:
            continue
        osm_id = f"{osm_type}:{osm_num}"
        if osm_id in seen_ids:
            continue

        tags = elem.get("tags")
        if not isinstance(tags, dict):
            continue

        name = _clean_tag(tags, "name", "official_name", "short_name")
        if not name:
            # Skip anonymous nodes without a clinic or practice name
            continue

        lat_val: float | None = None
        lng_val: float | None = None
        if isinstance(elem.get("lat"), int | float) and isinstance(elem.get("lon"), int | float):
            lat_val = float(elem["lat"])
            lng_val = float(elem["lon"])
        elif isinstance(elem.get("center"), dict):
            center = elem["center"]
            if isinstance(center.get("lat"), int | float) and isinstance(
                center.get("lon"), int | float
            ):
                lat_val = float(center["lat"])
                lng_val = float(center["lon"])

        if lat_val is None or lng_val is None:
            continue

        dist = round(haversine_km(origin_lat, origin_lng, lat_val, lng_val), 2)
        if dist > radius_km:
            continue

        raw_category = _clean_tag(tags, "healthcare", "amenity") or "clinic"
        specialty = _clean_tag(tags, "healthcare:speciality", "medical_specialty")
        address = _build_osm_address(tags)
        phone = _clean_tag(tags, "phone", "contact:phone", "mobile", "contact:mobile")
        opening_hours = _clean_tag(tags, "opening_hours")

        seen_ids.add(osm_id)
        clinics.append(
            ExternalOsmClinic(
                osm_id=osm_id,
                name=name,
                category=raw_category.replace("_", " "),
                specialty=specialty.replace(";", ", ") if specialty else None,
                address=address,
                phone=phone,
                opening_hours=opening_hours,
                lat=lat_val,
                lng=lng_val,
                distance_km=dist,
            )
        )

    clinics.sort(key=lambda c: (c.distance_km, c.name.lower()))
    return clinics[:limit]


class OverpassClinicClient:
    """Throttled, TTL-cached Overpass API client for local OSM healthcare discovery."""

    def __init__(
        self,
        *,
        base_url: str = "https://overpass-api.de/api/interpreter",
        timeout_seconds: float = 8.0,
        min_interval_seconds: float = 1.0,
        cache_ttl_seconds: int = 3600,
        max_cache_entries: int = 256,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.strip()
        self._timeout = timeout_seconds
        self._min_interval = min_interval_seconds
        self._cache_ttl = cache_ttl_seconds
        self._max_cache_entries = max_cache_entries
        self._transport = transport
        self._lock = asyncio.Lock()
        self._last_request_at = 0.0
        self._cache: OrderedDict[str, tuple[float, list[ExternalOsmClinic]]] = OrderedDict()

    def _get_cached(self, key: str) -> list[ExternalOsmClinic] | None:
        if self._cache_ttl <= 0:
            return None
        entry = self._cache.get(key)
        if entry is None:
            return None
        expires_at, items = entry
        if time.monotonic() > expires_at:
            self._cache.pop(key, None)
            return None
        self._cache.move_to_end(key)
        return items

    def _set_cached(self, key: str, items: list[ExternalOsmClinic]) -> None:
        if self._cache_ttl <= 0:
            return
        self._cache[key] = (time.monotonic() + self._cache_ttl, items)
        self._cache.move_to_end(key)
        while len(self._cache) > self._max_cache_entries:
            self._cache.popitem(last=False)

    async def search_nearby(
        self,
        *,
        lat: float,
        lng: float,
        radius_km: float = 10.0,
        limit: int = 30,
    ) -> tuple[list[ExternalOsmClinic], bool, bool]:
        """Return ``(clinics, cached, degraded)`` for external OSM healthcare facilities."""
        bounded_radius_km = min(max(radius_km, 0.5), 25.0)
        cache_key = f"ovp:{lat:.3f}:{lng:.3f}:{bounded_radius_km:.1f}:{limit}"
        cached_items = self._get_cached(cache_key)
        if cached_items is not None:
            return cached_items, True, False

        lat_delta = bounded_radius_km / 111.0
        cos_lat = max(0.2, math.cos(math.radians(lat)))
        lng_delta = bounded_radius_km / (111.0 * cos_lat)
        south = max(-90.0, lat - lat_delta)
        north = min(90.0, lat + lat_delta)
        west = max(-180.0, lng - lng_delta)
        east = min(180.0, lng + lng_delta)
        bbox = f"{south:.5f},{west:.5f},{north:.5f},{east:.5f}"

        query = (
            "[out:json][timeout:8];"
            "("
            f'nwr["amenity"~"^(clinic|doctors)$"]({bbox});'
            f'nwr["healthcare"~"^(doctor|clinic|centre|medical_practice)$"]({bbox});'
            ");"
            "out center 50;"
        )

        async with self._lock:
            now = time.monotonic()
            elapsed = now - self._last_request_at
            if elapsed < self._min_interval:
                await asyncio.sleep(self._min_interval - elapsed)
            try:
                async with httpx.AsyncClient(
                    timeout=self._timeout,
                    transport=self._transport,
                    headers={"User-Agent": "LOCDOCT/1.0 (+https://locdoct.vercel.app)"},
                    follow_redirects=True,
                ) as client:
                    response = await client.post(self._base_url, data={"data": query})
                    self._last_request_at = time.monotonic()
                    response.raise_for_status()
                    payload: dict[str, Any] = response.json()
            except (httpx.HTTPError, ValueError):
                return [], False, True

        elements = payload.get("elements")
        if not isinstance(elements, list):
            return [], False, True

        clinics = parse_overpass_elements(
            [el for el in elements if isinstance(el, dict)],
            origin_lat=lat,
            origin_lng=lng,
            radius_km=bounded_radius_km,
            limit=limit,
        )
        self._set_cached(cache_key, clinics)
        return clinics, False, False
