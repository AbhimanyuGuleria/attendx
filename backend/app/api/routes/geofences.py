from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    PaginationParams,
    page_count,
    require_roles,
)
from app.core.errors import AppError
from app.db.session import get_db
from app.models.academic import Geofence
from app.models.enums import UserRole
from app.schemas.common import Page
from app.schemas.geofence import (
    GeofenceCreateRequest,
    GeofenceItem,
    GeofenceUpdateRequest,
)
from app.services.geofences import (
    create_geofence,
    deactivate_geofence,
    get_geofence,
    get_geofence_with_coordinates,
    list_geofences,
    update_geofence,
)

router = APIRouter(prefix="/geofences", tags=["geofences"])


def _role_value(context: AuthContext) -> str:
    role = context.user.role
    return role.value if hasattr(role, "value") else str(role)


def _item(
    geofence: Geofence, latitude: float, longitude: float
) -> GeofenceItem:
    return GeofenceItem(
        id=geofence.id,
        name=geofence.name,
        address=geofence.address,
        latitude=latitude,
        longitude=longitude,
        radius_m=geofence.radius_m,
        is_active=geofence.is_active,
        created_by=geofence.created_by,
        created_at=geofence.created_at,
        updated_at=geofence.updated_at,
    )


@router.post(
    "",
    response_model=GeofenceItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a circular geofence",
)
def create_geofence_endpoint(
    payload: GeofenceCreateRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> GeofenceItem:
    geofence, latitude, longitude = create_geofence(
        db, payload, actor=context.user, request=request
    )
    db.commit()
    return _item(geofence, latitude, longitude)


@router.get(
    "",
    response_model=Page[GeofenceItem],
    summary="List geofences",
)
def list_geofences_endpoint(
    include_inactive: bool = Query(default=False),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(
        require_roles(UserRole.ADMIN, UserRole.FACULTY)
    ),
    db: Session = Depends(get_db),
) -> Page[GeofenceItem]:
    if include_inactive and _role_value(context) != UserRole.ADMIN.value:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Only an administrator may list inactive geofences.",
        )

    rows, total = list_geofences(
        db,
        include_inactive=include_inactive,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[GeofenceItem](
        items=[_item(geofence, latitude, longitude) for geofence, latitude, longitude in rows],
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.get(
    "/{geofence_id}",
    response_model=GeofenceItem,
    summary="Get geofence details",
)
def get_geofence_endpoint(
    geofence_id: uuid.UUID,
    context: AuthContext = Depends(
        require_roles(UserRole.ADMIN, UserRole.FACULTY)
    ),
    db: Session = Depends(get_db),
) -> GeofenceItem:
    geofence, latitude, longitude = get_geofence_with_coordinates(db, geofence_id)
    return _item(geofence, latitude, longitude)


@router.patch(
    "/{geofence_id}",
    response_model=GeofenceItem,
    summary="Update a geofence",
)
def update_geofence_endpoint(
    geofence_id: uuid.UUID,
    payload: GeofenceUpdateRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> GeofenceItem:
    geofence = get_geofence(db, geofence_id)
    geofence, latitude, longitude = update_geofence(
        db,
        geofence,
        payload,
        actor=context.user,
        request=request,
    )
    db.commit()
    return _item(geofence, latitude, longitude)


@router.post(
    "/{geofence_id}/deactivate",
    response_model=GeofenceItem,
    summary="Deactivate a geofence",
)
def deactivate_geofence_endpoint(
    geofence_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> GeofenceItem:
    geofence = get_geofence(db, geofence_id)
    geofence, latitude, longitude = deactivate_geofence(
        db, geofence, actor=context.user, request=request
    )
    db.commit()
    return _item(geofence, latitude, longitude)
