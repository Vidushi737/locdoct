"""Geocoding provider abstraction with manual coordinates fallback."""

from typing import Protocol

from app.core.errors import BadRequestError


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


def get_geocoding_provider() -> GeocodingProvider:
    """Return the configured geocoding provider instance."""
    return ManualCoordinatesProvider()
