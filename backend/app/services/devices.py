from __future__ import annotations

from datetime import datetime

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import hash_installation_id
from app.models.auth import Device, User
from app.schemas.auth import DevicePayload
from app.services.audit import write_audit
from app.services.tokens import utcnow


def _hash(payload: DevicePayload) -> str:
    return hash_installation_id(payload.installation_id)


def _update_metadata(device: Device, payload: DevicePayload) -> None:
    device.platform = payload.platform
    if payload.manufacturer is not None:
        device.manufacturer = payload.manufacturer
    if payload.model is not None:
        device.model = payload.model
    if payload.os_version is not None:
        device.os_version = payload.os_version
    if payload.app_version is not None:
        device.app_version = payload.app_version
    device.last_seen_at = utcnow()


def resolve_login_device(
    db: Session,
    *,
    user: User,
    payload: DevicePayload,
    request: Request | None = None,
) -> tuple[Device, bool]:
    """Bind or refresh the caller's installation.

    Returns the device and whether it was newly created.
    """
    installation_hash = _hash(payload)

    active = db.scalar(
        select(Device).where(
            Device.installation_id_hash == installation_hash,
            Device.is_active.is_(True),
        )
    )
    if active is not None:
        if active.user_id != user.id:
            raise AppError(
                409,
                "DEVICE_ALREADY_BOUND",
                "This installation is already bound to another account.",
            )
        _update_metadata(active, payload)
        db.flush()
        return active, False

    # A revoked installation stays attached to its original account. Releasing it
    # to a different account requires an explicit administrative action, so a
    # stolen or shared phone cannot silently move to a new identity.
    foreign = db.scalar(
        select(Device.id).where(
            Device.installation_id_hash == installation_hash,
            Device.user_id != user.id,
        )
    )
    if foreign is not None:
        raise AppError(
            409,
            "DEVICE_ALREADY_BOUND",
            "This installation was previously bound to another account.",
        )

    revoked = db.scalar(
        select(Device)
        .where(
            Device.user_id == user.id,
            Device.installation_id_hash == installation_hash,
            Device.is_active.is_(False),
        )
        .order_by(Device.bound_at.desc())
        .limit(1)
    )
    if revoked is not None:
        raise AppError(
            403,
            "DEVICE_REVOKED",
            "This device has been revoked. Ask an administrator to reactivate it.",
        )

    active_count = db.scalar(
        select(func.count())
        .select_from(Device)
        .where(Device.user_id == user.id, Device.is_active.is_(True))
    )
    if (active_count or 0) >= settings.max_active_devices:
        raise AppError(
            409,
            "DEVICE_LIMIT_REACHED",
            f"At most {settings.max_active_devices} active devices are allowed.",
        )

    device = Device(
        user_id=user.id,
        installation_id_hash=installation_hash,
        platform=payload.platform,
        manufacturer=payload.manufacturer,
        model=payload.model,
        os_version=payload.os_version,
        app_version=payload.app_version,
        is_active=True,
        bound_at=utcnow(),
        last_seen_at=utcnow(),
    )
    db.add(device)
    db.flush()
    write_audit(
        db,
        actor_id=user.id,
        action="DEVICE_BOUND",
        entity_type="device",
        entity_id=device.id,
        details={"platform": payload.platform},
        request=request,
    )
    return device, True


def revoke_device(
    db: Session,
    *,
    device: Device,
    actor: User,
    request: Request | None = None,
    now: datetime | None = None,
) -> Device:
    from app.services.tokens import revoke_device_tokens

    if not device.is_active:
        return device

    revoked_at = now or utcnow()
    device.is_active = False
    device.revoked_at = revoked_at
    revoke_device_tokens(db, device.id, "DEVICE_REVOKED", revoked_at=revoked_at)
    write_audit(
        db,
        actor_id=actor.id,
        action="DEVICE_REVOKED",
        entity_type="device",
        entity_id=device.id,
        details={"user_id": str(device.user_id)},
        request=request,
    )
    db.flush()
    return device


def activate_device(
    db: Session,
    *,
    device: Device,
    actor: User,
    request: Request | None = None,
    now: datetime | None = None,
) -> Device:
    if device.is_active:
        return device

    conflict = db.scalar(
        select(Device).where(
            Device.installation_id_hash == device.installation_id_hash,
            Device.is_active.is_(True),
            Device.id != device.id,
        )
    )
    if conflict is not None:
        raise AppError(
            409,
            "DEVICE_ALREADY_BOUND",
            "Another active device uses this installation identifier.",
        )

    device.is_active = True
    device.revoked_at = None
    device.last_seen_at = now or utcnow()
    write_audit(
        db,
        actor_id=actor.id,
        action="DEVICE_ACTIVATED",
        entity_type="device",
        entity_id=device.id,
        details={"user_id": str(device.user_id)},
        request=request,
    )
    db.flush()
    return device
