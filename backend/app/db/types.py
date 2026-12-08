"""Custom SQLAlchemy column types and PostGIS expression helpers."""

from typing import Any

from sqlalchemy import cast
from sqlalchemy.sql import func
from sqlalchemy.types import UserDefinedType


class GeographyPoint(UserDefinedType[Any]):
    """PostgreSQL PostGIS GEOGRAPHY(Point, 4326) column type."""

    cache_ok = True

    def get_col_spec(self, **kw: Any) -> str:  # noqa: ARG002
        return "GEOGRAPHY(Point, 4326)"


class _GeometryType(UserDefinedType[Any]):
    cache_ok = True

    def get_col_spec(self, **kw: Any) -> str:  # noqa: ARG002
        return "geometry"


def point_geog(lat: float, lng: float) -> Any:
    """Build a PostGIS geography point expression from validated lat/lng."""
    return func.ST_GeogFromText(f"SRID=4326;POINT({lng} {lat})")


def extract_lat_expr(column: Any) -> Any:
    """Extract latitude (Y) from a PostGIS geography column."""
    return func.ST_Y(cast(column, _GeometryType()))


def extract_lng_expr(column: Any) -> Any:
    """Extract longitude (X) from a PostGIS geography column."""
    return func.ST_X(cast(column, _GeometryType()))


def st_dwithin_meters(column: Any, lat: float, lng: float, meters: float) -> Any:
    """Filter rows where geography column is within distance in meters."""
    return func.ST_DWithin(column, point_geog(lat, lng), meters)


def st_distance_meters(column: Any, lat: float, lng: float) -> Any:
    """Compute spherical distance in meters from geography column to lat/lng."""
    return func.ST_Distance(column, point_geog(lat, lng))
