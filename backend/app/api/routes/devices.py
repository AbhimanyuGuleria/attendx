from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    PaginationParams,
    get_auth_context,
    page_count,
    require_roles,
)
from app.core.errors import AppError
from app.db.session import get_db
from app.models.auth import Device
from app.models.enums import UserRole
from app.schemas.common import Page
from app.schemas.device import DevicePublic
from app.services.devices import activate_device, revoke_device

router = APIRouter(prefix="/devices", tags=["devices"])


def _get_device(db: Session, device_id: uuid.UUID) -> Device:
    device = db.get(Device, device_id)
    if device is None:
        raise AppError(404, "NOT_FOUND", "Device not found.")
    return device


@router.get(
    "",
    response_model=Page[DevicePublic],
    summary="List devices",
)
def list_devices(
    user_id: uuid.UUID | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Page[DevicePublic]:
    conditions = []
    if user_id is not None:
        conditions.append(Device.user_id == user_id)
    if is_active is not None:
        conditions.append(Device.is_active.is_(is_active))

    total = (
        db.scalar(select(func.count()).select_from(Device).where(*conditions)) or 0
    )
    devices = db.scalars(
        select(Device)
        .where(*conditions)
        .order_by(Device.bound_at.desc())
        .offset((pagination.page - 1) * pagination.page_size)
        .limit(pagination.page_size)
    ).all()

    return Page[DevicePublic](
        items=[DevicePublic.model_validate(device) for device in devices],
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.get(
    "/me",
    response_model=Page[DevicePublic],
    summary="List my devices",
)
def my_devices(
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> Page[DevicePublic]:
    conditions = [Device.user_id == context.user.id]
    total = (
        db.scalar(select(func.count()).select_from(Device).where(*conditions)) or 0
    )
    devices = db.scalars(
        select(Device)
        .where(*conditions)
        .order_by(Device.bound_at.desc())
        .offset((pagination.page - 1) * pagination.page_size)
        .limit(pagination.page_size)
    ).all()
    return Page[DevicePublic](
        items=[DevicePublic.model_validate(device) for device in devices],
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.post(
    "/{device_id}/revoke",
    response_model=DevicePublic,
    summary="Revoke a bound device",
)
def revoke_device_endpoint(
    device_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> DevicePublic:
    device = _get_device(db, device_id)
    revoke_device(db, device=device, actor=context.user, request=request)
    db.commit()
    return DevicePublic.model_validate(device)


@router.post(
    "/{device_id}/activate",
    response_model=DevicePublic,
    summary="Reactivate a revoked device",
)
def activate_device_endpoint(
    device_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> DevicePublic:
    device = _get_device(db, device_id)
    activate_device(db, device=device, actor=context.user, request=request)
    db.commit()
    return DevicePublic.model_validate(device)
