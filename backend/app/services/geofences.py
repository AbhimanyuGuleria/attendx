from __future__ import annotations

import re
import uuid

from fastapi import Request
from geoalchemy2.elements import WKTElement
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.academic import Geofence
from app.models.auth import User
from app.schemas.geofence import GeofenceCreateRequest, GeofenceUpdateRequest
from app.services.audit import write_audit

_WKT_POINT = re.compile(
    r"POINT\s*\(\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s+"
    r"([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s*\)"
)


def _is_postgres(db: Session) -> bool:
    return db.get_bind().dialect.name == "postgresql"


def _parse_wkt_center(value: object) -> tuple[float, float]:
    match = _WKT_POINT.search(str(value))
    if match is None:
        raise RuntimeError("Stored geofence centre is not a valid WKT point.")
    longitude = float(match.group(1))
    latitude = float(match.group(2))
    return latitude, longitude


def _center_value(db: Session, latitude: float, longitude: float) -> object:
    if _is_postgres(db):
        # PostGIS expects longitude first; this is an EWKT element for GEOGRAPHY.
        return WKTElement(f"POINT({longitude} {latitude})", srid=4326)
    return f"POINT({longitude} {latitude})"


def _latitude_longitude_columns():  # type: ignore[no-untyped-def]
    return (
        func.ST_Y(func.ST_GeomFromEWKB(Geofence.center)).label("latitude"),
        func.ST_X(func.ST_GeomFromEWKB(Geofence.center)).label("longitude"),
    )


def _transform_rows(
    db: Session, rows: list[tuple[Geofence, float | None, float | None]]
) -> list[tuple[Geofence, float, float]]:
    if _is_postgres(db):
        return [
            (geofence, float(latitude), float(longitude))
            for geofence, latitude, longitude in rows
            if latitude is not None and longitude is not None
        ]
    return [(geofence, *_parse_wkt_center(geofence.center)) for geofence, _, _ in rows]


def _trim_optional(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def create_geofence(
    db: Session,
    payload: GeofenceCreateRequest,
    *,
    actor: User,
    request: Request | None = None,
) -> tuple[Geofence, float, float]:
    name = payload.name.strip()
    if not name:
        raise AppError(422, "VALIDATION_ERROR", "Geofence name must not be blank.")

    geofence = Geofence(
        name=name,
        address=_trim_optional(payload.address),
        center=_center_value(db, payload.latitude, payload.longitude),
        radius_m=payload.radius_m,
        is_active=True,
        created_by=actor.id,
    )
    db.add(geofence)
    db.flush()

    write_audit(
        db,
        actor_id=actor.id,
        action="GEOFENCE_CREATED",
        entity_type="geofence",
        entity_id=geofence.id,
        details={
            "name": geofence.name,
            "latitude": payload.latitude,
            "longitude": payload.longitude,
            "radius_m": geofence.radius_m,
        },
        request=request,
    )
    return geofence, payload.latitude, payload.longitude


def _geofence_or_404(db: Session, geofence_id: uuid.UUID) -> Geofence:
    geofence = db.get(Geofence, geofence_id)
    if geofence is None:
        raise AppError(404, "NOT_FOUND", "Geofence not found.")
    return geofence


def _coordinates_for(db: Session, geofence: Geofence) -> tuple[float, float]:
    if not _is_postgres(db):
        return _parse_wkt_center(geofence.center)

    latitude_column, longitude_column = _latitude_longitude_columns()
    row = db.execute(
        select(latitude_column, longitude_column).where(Geofence.id == geofence.id)
    ).one()
    return float(row.latitude), float(row.longitude)


def get_geofence(db: Session, geofence_id: uuid.UUID) -> Geofence:
    return _geofence_or_404(db, geofence_id)


def get_geofence_with_coordinates(
    db: Session, geofence_id: uuid.UUID
) -> tuple[Geofence, float, float]:
    geofence = _geofence_or_404(db, geofence_id)
    latitude, longitude = _coordinates_for(db, geofence)
    return geofence, latitude, longitude


def list_geofences(
    db: Session,
    *,
    include_inactive: bool,
    offset: int,
    limit: int,
) -> tuple[list[tuple[Geofence, float, float]], int]:
    conditions = [] if include_inactive else [Geofence.is_active.is_(True)]
    total = (
        db.scalar(select(func.count()).select_from(Geofence).where(*conditions)) or 0
    )

    if _is_postgres(db):
        latitude_column, longitude_column = _latitude_longitude_columns()
        rows = db.execute(
            select(Geofence, latitude_column, longitude_column)
            .where(*conditions)
            .order_by(Geofence.name.asc(), Geofence.created_at.asc())
            .offset(offset)
            .limit(limit)
        ).all()
    else:
        rows = [
            (geofence, None, None)
            for geofence in db.scalars(
                select(Geofence)
                .where(*conditions)
                .order_by(Geofence.name.asc(), Geofence.created_at.asc())
                .offset(offset)
                .limit(limit)
            ).all()
        ]

    return _transform_rows(db, rows), total


def update_geofence(
    db: Session,
    geofence: Geofence,
    payload: GeofenceUpdateRequest,
    *,
    actor: User,
    request: Request | None = None,
) -> tuple[Geofence, float, float]:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        latitude, longitude = _coordinates_for(db, geofence)
        return geofence, latitude, longitude

    if "name" in changes:
        name = (changes["name"] or "").strip()
        if not name:
            raise AppError(422, "VALIDATION_ERROR", "Geofence name must not be blank.")
        geofence.name = name

    if "address" in changes:
        geofence.address = _trim_optional(changes["address"])

    if "radius_m" in changes:
        geofence.radius_m = changes["radius_m"]

    latitude, longitude = _coordinates_for(db, geofence)
    if "latitude" in changes and "longitude" in changes:
        latitude = changes["latitude"]
        longitude = changes["longitude"]
        geofence.center = _center_value(db, latitude, longitude)

    db.flush()
    write_audit(
        db,
        actor_id=actor.id,
        action="GEOFENCE_UPDATED",
        entity_type="geofence",
        entity_id=geofence.id,
        details={
            "fields": sorted(changes),
            "latitude": latitude,
            "longitude": longitude,
            "radius_m": geofence.radius_m,
        },
        request=request,
    )
    return geofence, latitude, longitude


def deactivate_geofence(
    db: Session,
    geofence: Geofence,
    *,
    actor: User,
    request: Request | None = None,
) -> tuple[Geofence, float, float]:
    latitude, longitude = _coordinates_for(db, geofence)
    if not geofence.is_active:
        return geofence, latitude, longitude

    geofence.is_active = False
    db.flush()
    write_audit(
        db,
        actor_id=actor.id,
        action="GEOFENCE_DEACTIVATED",
        entity_type="geofence",
        entity_id=geofence.id,
        details={"name": geofence.name},
        request=request,
    )
    return geofence, latitude, longitude
