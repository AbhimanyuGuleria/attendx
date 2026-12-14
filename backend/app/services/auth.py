from __future__ import annotations

import uuid
from dataclasses import dataclass

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    hash_installation_id,
    hash_password,
    hash_token,
    password_needs_rehash,
    validate_password_strength,
    verify_password,
)
from app.models.auth import Device, RefreshToken, User
from app.models.enums import UserRole
from app.schemas.auth import DevicePayload, RegisterRequest
from app.services.audit import request_ip, request_user_agent, write_audit
from app.services.devices import resolve_login_device
from app.services.tokens import (
    IssuedTokens,
    as_aware_utc,
    issue_token_pair,
    revoke_family,
    revoke_user_tokens,
    utcnow,
)


def normalize_email(email: str) -> str:
    return str(email).strip().lower()


def normalize_text(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def role_value(user: User) -> str:
    return user.role.value if hasattr(user.role, "value") else str(user.role)


def _validate_password(password: str) -> None:
    try:
        validate_password_strength(password)
    except ValueError as exc:
        raise AppError(422, "PASSWORD_POLICY_VIOLATION", str(exc)) from exc


@dataclass(frozen=True)
class LoginResult:
    user: User
    device: Device | None
    device_is_new: bool
    tokens: IssuedTokens


@dataclass(frozen=True)
class RotatedTokens:
    user: User
    device_id: uuid.UUID | None
    tokens: IssuedTokens


def register_student(
    db: Session,
    payload: RegisterRequest,
    *,
    request: Request | None = None,
) -> tuple[User, IssuedTokens]:
    email = normalize_email(str(payload.email))
    full_name = payload.full_name.strip()
    roll_number = payload.roll_number.strip()

    if not full_name:
        raise AppError(422, "VALIDATION_ERROR", "Full name must not be blank.")
    if not roll_number:
        raise AppError(422, "VALIDATION_ERROR", "Roll number must not be blank.")
    _validate_password(payload.password)

    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise AppError(409, "EMAIL_ALREADY_REGISTERED", "Email is already registered.")
    if db.scalar(select(User.id).where(User.roll_number == roll_number)) is not None:
        raise AppError(
            409, "ROLL_NUMBER_ALREADY_REGISTERED", "Roll number is already registered."
        )

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=full_name,
        role=UserRole.STUDENT,
        roll_number=roll_number,
        department=normalize_text(payload.department),
        phone=normalize_text(payload.phone),
        is_active=True,
        token_version=0,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(409, "CONFLICT", "The account could not be created.") from exc

    write_audit(
        db,
        actor_id=user.id,
        action="USER_CREATED",
        entity_type="user",
        entity_id=user.id,
        details={"role": UserRole.STUDENT.value, "source": "self_registration"},
        request=request,
    )
    tokens = issue_token_pair(
        db,
        user,
        created_ip=request_ip(request),
        user_agent=request_user_agent(request),
    )
    return user, tokens


def login(
    db: Session,
    *,
    email: str,
    password: str,
    device: DevicePayload | None,
    request: Request | None = None,
) -> LoginResult:
    normalized_email = normalize_email(email)
    user = db.scalar(select(User).where(User.email == normalized_email))

    if user is None:
        verify_password(password, DUMMY_PASSWORD_HASH)
        write_audit(
            db,
            actor_id=None,
            action="LOGIN_FAILED",
            entity_type="user",
            details={"email": normalized_email, "reason": "UNKNOWN_EMAIL"},
            request=request,
        )
        db.commit()
        raise AppError(401, "AUTH_INVALID_CREDENTIALS", "Email or password is incorrect.")

    if not verify_password(password, user.password_hash):
        write_audit(
            db,
            actor_id=user.id,
            action="LOGIN_FAILED",
            entity_type="user",
            entity_id=user.id,
            details={"email": normalized_email, "reason": "BAD_PASSWORD"},
            request=request,
        )
        db.commit()
        raise AppError(401, "AUTH_INVALID_CREDENTIALS", "Email or password is incorrect.")

    if not user.is_active:
        write_audit(
            db,
            actor_id=user.id,
            action="LOGIN_FAILED",
            entity_type="user",
            entity_id=user.id,
            details={"email": normalized_email, "reason": "INACTIVE"},
            request=request,
        )
        db.commit()
        raise AppError(403, "USER_INACTIVE", "This account is inactive.")

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)

    bound_device: Device | None = None
    device_is_new = False
    if device is not None:
        bound_device, device_is_new = resolve_login_device(
            db, user=user, payload=device, request=request
        )

    user.last_login_at = utcnow()
    tokens = issue_token_pair(
        db,
        user,
        device_id=bound_device.id if bound_device else None,
        created_ip=request_ip(request),
        user_agent=request_user_agent(request),
    )
    return LoginResult(
        user=user,
        device=bound_device,
        device_is_new=device_is_new,
        tokens=tokens,
    )


def _audit_refresh_reuse(
    db: Session,
    token: RefreshToken,
    *,
    reason: str,
    request: Request | None,
) -> None:
    revoke_family(db, token.family_id, "REUSED")
    write_audit(
        db,
        actor_id=token.user_id,
        action="REFRESH_TOKEN_REUSED",
        entity_type="refresh_token",
        entity_id=token.id,
        details={"family_id": str(token.family_id), "reason": reason},
        request=request,
    )
    db.commit()


def rotate_refresh_token(
    db: Session,
    *,
    raw_refresh_token: str,
    installation_id: str | None,
    request: Request | None = None,
) -> RotatedTokens:
    token_hash = hash_token(raw_refresh_token)
    token = db.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == token_hash)
        .with_for_update()
    )
    if token is None:
        raise AppError(401, "AUTH_TOKEN_INVALID", "Refresh token is invalid.")

    if token.revoked_at is not None:
        _audit_refresh_reuse(
            db, token, reason="REVOKED_TOKEN_PRESENTED", request=request
        )
        raise AppError(
            401, "AUTH_REFRESH_REUSED", "Refresh token reuse detected. Sign in again."
        )

    now = utcnow()
    if as_aware_utc(token.expires_at) <= now:
        token.revoked_at = now
        token.revoked_reason = "EXPIRED"
        db.commit()
        raise AppError(401, "AUTH_TOKEN_EXPIRED", "Refresh token has expired.")

    user = db.get(User, token.user_id)
    if user is None:
        raise AppError(401, "AUTH_TOKEN_INVALID", "Refresh token is invalid.")

    if not user.is_active:
        revoke_family(db, token.family_id, "ADMIN_REVOKED", revoked_at=now)
        db.commit()
        raise AppError(403, "USER_INACTIVE", "This account is inactive.")

    device: Device | None = None
    if token.device_id is not None:
        device = db.get(Device, token.device_id)
        if device is None or not device.is_active or device.user_id != user.id:
            revoke_family(db, token.family_id, "DEVICE_REVOKED", revoked_at=now)
            db.commit()
            raise AppError(
                403, "DEVICE_REVOKED", "This device is no longer active. Sign in again."
            )

        supplied_hash = (
            hash_installation_id(installation_id.strip()) if installation_id else None
        )
        if supplied_hash != device.installation_id_hash:
            revoke_family(db, token.family_id, "DEVICE_REVOKED", revoked_at=now)
            write_audit(
                db,
                actor_id=user.id,
                action="REFRESH_DEVICE_MISMATCH",
                entity_type="refresh_token",
                entity_id=token.id,
                details={"device_id": str(device.id)},
                request=request,
            )
            db.commit()
            raise AppError(
                401,
                "AUTH_TOKEN_INVALID",
                "The installation identifier does not match this session.",
            )

    token.revoked_at = now
    token.revoked_reason = "ROTATED"

    tokens = issue_token_pair(
        db,
        user,
        device_id=token.device_id,
        family_id=token.family_id,
        parent_id=token.id,
        issued_at=now,
        created_ip=request_ip(request),
        user_agent=request_user_agent(request),
    )
    token.replaced_by_id = tokens.refresh_token_id
    db.flush()

    return RotatedTokens(user=user, device_id=token.device_id, tokens=tokens)


def logout(
    db: Session,
    *,
    user: User,
    raw_refresh_token: str,
    request: Request | None = None,
) -> None:
    token = db.scalar(
        select(RefreshToken).where(
            RefreshToken.token_hash == hash_token(raw_refresh_token)
        )
    )
    if token is None or token.user_id != user.id:
        return

    revoke_family(db, token.family_id, "LOGOUT")
    write_audit(
        db,
        actor_id=user.id,
        action="LOGOUT",
        entity_type="refresh_token",
        entity_id=token.id,
        details={"family_id": str(token.family_id)},
        request=request,
    )


def change_password(
    db: Session,
    *,
    user: User,
    current_password: str,
    new_password: str,
    request: Request | None = None,
) -> None:
    if not verify_password(current_password, user.password_hash):
        raise AppError(
            400, "CURRENT_PASSWORD_INCORRECT", "The current password is incorrect."
        )
    _validate_password(new_password)
    if current_password == new_password:
        raise AppError(
            422,
            "PASSWORD_POLICY_VIOLATION",
            "The new password must differ from the current password.",
        )

    now = utcnow()
    user.password_hash = hash_password(new_password)
    user.token_version += 1
    revoke_user_tokens(db, user.id, "PASSWORD_CHANGED", revoked_at=now)
    write_audit(
        db,
        actor_id=user.id,
        action="PASSWORD_CHANGED",
        entity_type="user",
        entity_id=user.id,
        request=request,
    )

