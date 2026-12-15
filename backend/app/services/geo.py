from __future__ import annotations

import logging
import math
import uuid

from geoalchemy2.elements import WKTElement
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.session import Session as AttendanceSession

logger = logging.getLogger("attendx.geo")

EARTH_RADIUS_M = 6371008.8
POSTGIS_ABSOLUTE_TOLERANCE_M = 1.0
POSTGIS_RELATIVE_TOLERANCE = 0.01


def is_postgres(db: Session) -> bool:
    return db.get_bind().dialect.name == "postgresql"


def point_value(db: Session, latitude: float, longitude: float) -> object:
    """Build a geography point with longitude first.

    SQLite cannot store geography, so tests use a WKT text variant. PostgreSQL
    receives a real geography value.
    """

    if is_postgres(db):
        return WKTElement(f"POINT({longitude} {latitude})", srid=4326)
    return f"POINT({longitude} {latitude})"


def haversine_m(
    latitude_a: float,
    longitude_a: float,
    latitude_b: float,
    longitude_b: float,
) -> float:
    """Great-circle distance in metres.

    This is a cross-check and the test fallback. PostGIS geography distance is
    authoritative in production.
    """

    lat_a = math.radians(latitude_a)
    lat_b = math.radians(latitude_b)
    delta_lat = lat_b - lat_a
    delta_lon = math.radians(longitude_b - longitude_a)
    haversine = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin(delta_lon / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(haversine))


def session_center_distance_m(
    db: Session,
    *,
    session_id: uuid.UUID,
    latitude: float,
    longitude: float,
    center_latitude: float,
    center_longitude: float,
) -> tuple[float, str]:
    """Return the authoritative distance from a session centre.

    PostgreSQL uses ``ST_Distance`` on geography. The Haversine value is always
    computed and compared; a large mismatch fails closed because it indicates a
    coordinate-order or database problem.
    """

    haversine = haversine_m(center_latitude, center_longitude, latitude, longitude)
    if not is_postgres(db):
        return haversine, "haversine"

    try:
        point = func.ST_GeogFromText(
            f"SRID=4326;POINT({float(longitude)} {float(latitude)})"
        )
        value = db.scalar(
            select(
                func.ST_Distance(AttendanceSession.center_snapshot, point)
            ).where(AttendanceSession.id == session_id)
        )
    except SQLAlchemyError as exc:
        logger.exception("PostGIS distance query failed session_id=%s", session_id)
        raise AppError(
            503,
            "DATABASE_UNAVAILABLE",
            "Location verification is temporarily unavailable.",
        ) from exc

    if value is None:
        logger.error("PostGIS distance returned no row session_id=%s", session_id)
        raise AppError(
            503,
            "DATABASE_UNAVAILABLE",
            "Location verification is temporarily unavailable.",
        )

    distance = float(value)
    if not math.isfinite(distance) or distance < 0:
        logger.error(
            "PostGIS distance returned an invalid value session_id=%s value=%r",
            session_id,
            value,
        )
        raise AppError(
            503,
            "DATABASE_UNAVAILABLE",
            "Location verification is temporarily unavailable.",
        )

    tolerance = max(
        POSTGIS_ABSOLUTE_TOLERANCE_M, distance * POSTGIS_RELATIVE_TOLERANCE
    )
    if abs(distance - haversine) > tolerance:
        logger.error(
            "distance mismatch session_id=%s postgis=%.3f haversine=%.3f",
            session_id,
            distance,
            haversine,
        )
        raise AppError(
            503,
            "DATABASE_UNAVAILABLE",
            "Location verification is temporarily unavailable.",
        )

    return distance, "postgis"
