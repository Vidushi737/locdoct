"""Zero-cost open-source geocoding abstraction (Manual + Photon/OSM)."""

from __future__ import annotations

import asyncio
import math
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.core.errors import BadRequestError


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance between two WGS84 coordinates in kilometers."""
    earth_radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * (math.sin(d_lambda / 2.0) ** 2)
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return earth_radius_km * c


@dataclass(slots=True)
class PhotonPlace:
    """Normalized OpenStreetMap place returned by Photon."""

    osm_place_id: str | None
    label: str
    formatted_address: str
    name: str | None
    street: str | None
    locality: str | None
    city: str | None
    state: str | None
    postal_code: str | None
    country: str | None
    lat: float
    lng: float


class GeocodingProvider(Protocol):
    """Interface for resolving clinic addresses to WGS84 (lat, lng) coordinates."""

    async def resolve_coordinates(
        self,
        *,
        address_line1: str,
        city: str,
        postal_code: str,
        lat: float | None,
        lng: float | None,
    ) -> tuple[float, float]:
        """Resolve and validate (latitude, longitude)."""


class ManualCoordinatesProvider:
    """Fallback provider requiring explicit client-supplied coordinates."""

    async def resolve_coordinates(
        self,
        *,
        address_line1: str,  # noqa: ARG002
        city: str,  # noqa: ARG002
        postal_code: str,  # noqa: ARG002
        lat: float | None,
        lng: float | None,
    ) -> tuple[float, float]:
        if lat is None or lng is None:
            raise BadRequestError(
                "COORDINATES_REQUIRED",
                "Latitude and longitude are required when manual coordinate lookup is used.",
            )
        if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
            raise BadRequestError(
                "INVALID_COORDINATES",
                "Coordinates must have latitude in [-90, 90] and longitude in [-180, 180].",
            )
        return float(lat), float(lng)


def _clean_str(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped if stripped else None


def parse_photon_feature(feature: dict[str, Any]) -> PhotonPlace | None:
    """Convert a GeoJSON feature from Photon into a normalized PhotonPlace."""
    geometry = feature.get("geometry") or {}
    coords = geometry.get("coordinates")
    if not isinstance(coords, list) or len(coords) < 2:
        return None
    try:
        lng = float(coords[0])
        lat = float(coords[1])
    except (TypeError, ValueError):
        return None
    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
        return None

    props = feature.get("properties") or {}
    osm_type = _clean_str(props.get("osm_type"))
    osm_id = props.get("osm_id")
    osm_place_id = f"{osm_type}:{osm_id}" if osm_type and osm_id is not None else None

    name = _clean_str(props.get("name"))
    housenumber = _clean_str(props.get("housenumber"))
    street_part = _clean_str(props.get("street"))
    street = " ".join(part for part in (housenumber, street_part) if part) or None
    locality = (
        _clean_str(props.get("district"))
        or _clean_str(props.get("locality"))
        or _clean_str(props.get("county"))
    )
    city = (
        _clean_str(props.get("city"))
        or _clean_str(props.get("town"))
        or _clean_str(props.get("village"))
        or _clean_str(props.get("county"))
    )
    state = _clean_str(props.get("state"))
    postal_code = _clean_str(props.get("postcode"))
    country = _clean_str(props.get("country"))

    ordered_parts: list[str] = []
    for candidate in (name, street, locality, city, state, postal_code, country):
        if candidate and candidate not in ordered_parts:
            ordered_parts.append(candidate)

    formatted_address = ", ".join(ordered_parts) if ordered_parts else f"{lat:.5f}, {lng:.5f}"
    label = ordered_parts[0] if ordered_parts else formatted_address
    return PhotonPlace(
        osm_place_id=osm_place_id,
        label=label,
        formatted_address=formatted_address,
        name=name,
        street=street,
        locality=locality,
        city=city,
        state=state,
        postal_code=postal_code,
        country=country,
        lat=lat,
        lng=lng,
    )


class PhotonGeocodingClient:
    """Rate-limited, cached client for self-hosted or community Photon (OSM) endpoints."""

    def __init__(
        self,
        *,
        base_url: str = "https://photon.komoot.io",
        timeout_seconds: float = 6.0,
        min_interval_seconds: float = 0.35,
        cache_ttl_seconds: int = 86400,
        max_cache_entries: int = 512,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout_seconds
        self._min_interval = min_interval_seconds
        self._cache_ttl = cache_ttl_seconds
        self._max_cache_entries = max_cache_entries
        self._transport = transport
        self._lock = asyncio.Lock()
        self._last_request_at = 0.0
        self._cache: OrderedDict[str, tuple[float, list[PhotonPlace]]] = OrderedDict()

    def _get_cached(self, key: str) -> list[PhotonPlace] | None:
        if self._cache_ttl <= 0:
            return None
        entry = self._cache.get(key)
        if entry is None:
            return None
        expires_at, places = entry
        if time.monotonic() > expires_at:
            self._cache.pop(key, None)
            return None
        self._cache.move_to_end(key)
        return places

    def _set_cached(self, key: str, places: list[PhotonPlace]) -> None:
        if self._cache_ttl <= 0:
            return
        self._cache[key] = (time.monotonic() + self._cache_ttl, places)
        self._cache.move_to_end(key)
        while len(self._cache) > self._max_cache_entries:
            self._cache.popitem(last=False)

    async def _throttled_get(self, path: str, params: dict[str, Any]) -> dict[str, Any]:
        async with self._lock:
            now = time.monotonic()
            elapsed = now - self._last_request_at
            if elapsed < self._min_interval:
                await asyncio.sleep(self._min_interval - elapsed)
            headers = {"User-Agent": "LOCDOCT/1.0 (+https://locdoct.vercel.app)"}
            async with httpx.AsyncClient(
                base_url=self._base_url,
                timeout=self._timeout,
                transport=self._transport,
                headers=headers,
                follow_redirects=True,
            ) as client:
                response = await client.get(path, params=params)
                self._last_request_at = time.monotonic()
                response.raise_for_status()
                data: dict[str, Any] = response.json()
                return data

    async def search(
        self,
        *,
        query: str,
        limit: int = 5,
        lat: float | None = None,
        lng: float | None = None,
        lang: str = "en",
    ) -> tuple[list[PhotonPlace], bool, bool]:
        """Return ``(places, cached, degraded)`` for a Photon autocomplete query."""
        cleaned = " ".join(query.strip().split())
        if len(cleaned) < 2:
            return [], False, False

        lat_key = f"{lat:.2f}" if lat is not None else "n"
        lng_key = f"{lng:.2f}" if lng is not None else "n"
        cache_key = f"search:{cleaned.lower()}:{limit}:{lat_key}:{lng_key}"
        cached_places = self._get_cached(cache_key)
        if cached_places is not None:
            return cached_places, True, False

        params: dict[str, Any] = {"q": cleaned, "limit": limit, "lang": lang}
        if lat is not None and lng is not None:
            params["lat"] = round(lat, 4)
            params["lon"] = round(lng, 4)

        try:
            payload = await self._throttled_get("/api/", params)
        except (httpx.HTTPError, ValueError):
            return [], False, True

        features = payload.get("features") or []
        places: list[PhotonPlace] = []
        for feature in features:
            if isinstance(feature, dict):
                parsed = parse_photon_feature(feature)
                if parsed is not None:
                    places.append(parsed)
        self._set_cached(cache_key, places)
        return places, False, False

    async def reverse(
        self,
        *,
        lat: float,
        lng: float,
        lang: str = "en",
    ) -> tuple[PhotonPlace | None, bool, bool]:
        """Return ``(place, cached, degraded)`` for coordinates via Photon ``/reverse``."""
        if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
            raise BadRequestError(
                "INVALID_COORDINATES",
                "Latitude must be in [-90, 90] and longitude in [-180, 180].",
            )
        cache_key = f"rev:{lat:.4f}:{lng:.4f}:{lang}"
        cached_places = self._get_cached(cache_key)
        if cached_places is not None:
            return (cached_places[0] if cached_places else None), True, False

        try:
            payload = await self._throttled_get(
                "/reverse",
                {"lat": round(lat, 6), "lon": round(lng, 6), "lang": lang},
            )
        except (httpx.HTTPError, ValueError):
            return None, False, True

        features = payload.get("features") or []
        places: list[PhotonPlace] = []
        for feature in features:
            if isinstance(feature, dict):
                parsed = parse_photon_feature(feature)
                if parsed is not None:
                    places.append(parsed)
                    break
        self._set_cached(cache_key, places)
        return (places[0] if places else None), False, False


def get_geocoding_provider() -> GeocodingProvider:
    """Return the configured geocoding provider instance."""
    return ManualCoordinatesProvider()
