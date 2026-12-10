"""HTTP router for doctor-owned clinic chamber management."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.deps import get_db, get_settings_dep, require_role
from app.core.security import UserRole
from app.modules.auth.models import User
from app.modules.chambers.geocoding import (
    GeocodingProvider,
    PhotonGeocodingClient,
    PhotonPlace,
    get_geocoding_provider,
)
from app.modules.chambers.overpass import OverpassClinicClient
from app.modules.chambers.schemas import (
    ChamberCreate,
    ChamberOut,
    ChamberUpdate,
    ExternalClinicOut,
    ExternalClinicsResponseOut,
    LocationSearchResponseOut,
    LocationSuggestionOut,
    ReverseGeocodeOut,
)
from app.modules.chambers.service import (
    create_chamber,
    delete_my_chamber,
    get_my_chamber,
    list_my_chambers,
    update_my_chamber,
)

router = APIRouter(prefix="/chambers", tags=["chambers"])
location_router = APIRouter(prefix="/location", tags=["location"])


def _get_geocoding(request: Request) -> GeocodingProvider:
    override = getattr(request.app.state, "geocoding_provider", None)
    return override if override is not None else get_geocoding_provider()


def _get_photon_client(request: Request, settings: Settings) -> PhotonGeocodingClient:
    client = getattr(request.app.state, "photon_client", None)
    if isinstance(client, PhotonGeocodingClient):
        return client
    client = PhotonGeocodingClient(
        base_url=settings.photon_base_url,
        timeout_seconds=settings.photon_timeout_seconds,
        min_interval_seconds=settings.photon_min_interval_seconds,
        cache_ttl_seconds=settings.photon_cache_ttl_seconds,
    )
    request.app.state.photon_client = client
    return client


def _get_overpass_client(request: Request, settings: Settings) -> OverpassClinicClient:
    client = getattr(request.app.state, "overpass_client", None)
    if isinstance(client, OverpassClinicClient):
        return client
    client = OverpassClinicClient(
        base_url=settings.overpass_base_url,
        timeout_seconds=settings.overpass_timeout_seconds,
        min_interval_seconds=settings.overpass_min_interval_seconds,
        cache_ttl_seconds=settings.overpass_cache_ttl_seconds,
    )
    request.app.state.overpass_client = client
    return client


def _to_suggestion_out(place: PhotonPlace) -> LocationSuggestionOut:
    return LocationSuggestionOut(
        osm_place_id=place.osm_place_id,
        label=place.label,
        formatted_address=place.formatted_address,
        name=place.name,
        street=place.street,
        locality=place.locality,
        city=place.city,
        state=place.state,
        postal_code=place.postal_code,
        country=place.country,
        lat=place.lat,
        lng=place.lng,
    )


@router.post("", response_model=ChamberOut, status_code=status.HTTP_201_CREATED)
async def create_doctor_chamber(
    payload: ChamberCreate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ChamberOut:
    return await create_chamber(
        db,
        user=current_user,
        payload=payload,
        geocoding_provider=_get_geocoding(request),
    )


@router.get("", response_model=list[ChamberOut])
async def list_doctor_chambers(
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> list[ChamberOut]:
    return await list_my_chambers(db, user=current_user)


@router.get("/{chamber_id}", response_model=ChamberOut)
async def get_doctor_chamber(
    chamber_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ChamberOut:
    return await get_my_chamber(db, user=current_user, chamber_id=chamber_id)


@router.put("/{chamber_id}", response_model=ChamberOut)
async def update_doctor_chamber(
    chamber_id: uuid.UUID,
    payload: ChamberUpdate,
    request: Request,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> ChamberOut:
    return await update_my_chamber(
        db,
        user=current_user,
        chamber_id=chamber_id,
        payload=payload,
        geocoding_provider=_get_geocoding(request),
    )


@router.delete("/{chamber_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_doctor_chamber(
    chamber_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_my_chamber(db, user=current_user, chamber_id=chamber_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@location_router.get("/search", response_model=LocationSearchResponseOut)
async def search_location_suggestions(
    request: Request,
    q: Annotated[str, Query(min_length=2, max_length=160)],
    limit: Annotated[int, Query(ge=1, le=10)] = 5,
    lat: Annotated[float | None, Query(ge=-90.0, le=90.0)] = None,
    lng: Annotated[float | None, Query(ge=-180.0, le=180.0)] = None,
    settings: Settings = Depends(get_settings_dep),
) -> LocationSearchResponseOut:
    """Zero-cost Photon/OpenStreetMap autocomplete with server-side caching & throttling."""
    client = _get_photon_client(request, settings)
    places, cached, degraded = await client.search(query=q, limit=limit, lat=lat, lng=lng)
    return LocationSearchResponseOut(
        items=[_to_suggestion_out(place) for place in places],
        cached=cached,
        degraded=degraded,
    )


@location_router.get("/reverse-geocode", response_model=ReverseGeocodeOut)
async def reverse_geocode_coordinates(
    request: Request,
    lat: Annotated[float, Query(ge=-90.0, le=90.0)],
    lng: Annotated[float, Query(ge=-180.0, le=180.0)],
    settings: Settings = Depends(get_settings_dep),
) -> ReverseGeocodeOut:
    """Reverse-geocode explicit WGS84 coordinates using Photon/OpenStreetMap."""
    client = _get_photon_client(request, settings)
    place, cached, degraded = await client.reverse(lat=lat, lng=lng)
    return ReverseGeocodeOut(
        place=_to_suggestion_out(place) if place is not None else None,
        lat=lat,
        lng=lng,
        cached=cached,
        degraded=degraded,
    )


@location_router.get("/external-clinics", response_model=ExternalClinicsResponseOut)
async def list_external_osm_clinics(
    request: Request,
    lat: Annotated[float, Query(ge=-90.0, le=90.0)],
    lng: Annotated[float, Query(ge=-180.0, le=180.0)],
    radius_km: Annotated[float, Query(gt=0.0, le=50.0)] = 10.0,
    limit: Annotated[int, Query(ge=1, le=50)] = 25,
    settings: Settings = Depends(get_settings_dep),
) -> ExternalClinicsResponseOut:
    """Discover local clinics/practices from OpenStreetMap Overpass API (non-bookable)."""
    client = _get_overpass_client(request, settings)
    clinics, cached, degraded = await client.search_nearby(
        lat=lat, lng=lng, radius_km=radius_km, limit=limit
    )
    return ExternalClinicsResponseOut(
        items=[
            ExternalClinicOut(
                osm_id=c.osm_id,
                name=c.name,
                category=c.category,
                specialty=c.specialty,
                address=c.address,
                phone=c.phone,
                opening_hours=c.opening_hours,
                lat=c.lat,
                lng=c.lng,
                distance_km=c.distance_km,
            )
            for c in clinics
        ],
        cached=cached,
        degraded=degraded,
    )
