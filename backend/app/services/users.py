from __future__ import annotations

import uuid

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import (
    generate_temporary_password,
    hash_password,
    validate_password_strength,
)
from app.models.auth import User
from app.models.enums import UserRole
from app.schemas.user import UserCreateRequest, UserUpdateRequest
from app.services.audit import write_audit
from app.services.tokens import revoke_user_tokens, utcnow


def normalize_email(email: str) -> str:
    return str(email).strip().lower()


def _trim_optional(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def _validate_password(password: str) -> None:
    try:
        validate_password_strength(password)
    except ValueError as exc:
        raise AppError(422, "PASSWORD_POLICY_VIOLATION", str(exc)) from exc


def validate_role_fields(
    role: UserRole,
    roll_number: str | None,
    employee_id: str | None,
) -> None:
    if role is UserRole.STUDENT:
        if not roll_number:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "A roll number is required for a student account.",
            )
        if employee_id is not None:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "A student account cannot have an employee ID.",
            )
    elif role is UserRole.FACULTY:
        if not employee_id:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "An employee ID is required for a faculty account.",
            )
        if roll_number is not None:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "A faculty account cannot have a roll number.",
            )
    else:
        if roll_number is not None or employee_id is not None:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "An admin account cannot have a roll number or employee ID.",
            )


def _ensure_unique(
    db: Session,
    *,
    email: str | None = None,
    roll_number: str | None = None,
    employee_id: str | None = None,
    exclude_user_id: uuid.UUID | None = None,
) -> None:
    def conflict(column, value: str) -> bool:
        statement = select(User.id).where(column == value)
        if exclude_user_id is not None:
            statement = statement.where(User.id != exclude_user_id)
        return db.scalar(statement) is not None

    if email and conflict(User.email, email):
        raise AppError(409, "EMAIL_ALREADY_REGISTERED", "Email is already registered.")
    if roll_number and conflict(User.roll_number, roll_number):
        raise AppError(
            409, "ROLL_NUMBER_ALREADY_REGISTERED", "Roll number is already registered."
        )
    if employee_id and conflict(User.employee_id, employee_id):
        raise AppError(
            409,
            "EMPLOYEE_ID_ALREADY_REGISTERED",
            "Employee ID is already registered.",
        )


def create_user(
    db: Session,
    payload: UserCreateRequest,
    *,
    actor: User | None,
    request: Request | None = None,
) -> User:
    email = normalize_email(str(payload.email))
    full_name = payload.full_name.strip()
    roll_number = _trim_optional(payload.roll_number)
    employee_id = _trim_optional(payload.employee_id)

    if not full_name:
        raise AppError(422, "VALIDATION_ERROR", "Full name must not be blank.")
    _validate_password(payload.password)
    validate_role_fields(payload.role, roll_number, employee_id)
    _ensure_unique(
        db, email=email, roll_number=roll_number, employee_id=employee_id
    )

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=full_name,
        role=payload.role,
        roll_number=roll_number,
        employee_id=employee_id,
        department=_trim_optional(payload.department),
        phone=_trim_optional(payload.phone),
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
        actor_id=actor.id if actor else None,
        action="USER_CREATED",
        entity_type="user",
        entity_id=user.id,
        details={"role": payload.role.value, "source": "admin"},
        request=request,
    )
    return user


def get_user(db: Session, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(404, "NOT_FOUND", "User not found.")
    return user


def update_user(
    db: Session,
    *,
    user: User,
    payload: UserUpdateRequest,
    actor: User,
    actor_is_admin: bool,
    request: Request | None = None,
) -> User:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        return user

    if "full_name" in changes:
        full_name = (changes["full_name"] or "").strip()
        if not full_name:
            raise AppError(422, "VALIDATION_ERROR", "Full name must not be blank.")
        user.full_name = full_name

    if "phone" in changes:
        user.phone = _trim_optional(changes["phone"])

    if not actor_is_admin:
        disallowed = set(changes) - {"full_name", "phone"}
        if disallowed:
            raise AppError(
                403,
                "AUTH_FORBIDDEN",
                "Only an administrator may change these fields.",
            )
        db.flush()
        return user

    new_role = changes.get("role")
    old_role = user.role
    role_changed = new_role is not None and new_role != old_role
    if role_changed:
        if old_role is UserRole.ADMIN and user.is_active:
            active_admins = db.scalar(
                select(func.count())
                .select_from(User)
                .where(User.role == UserRole.ADMIN, User.is_active.is_(True))
            )
            if (active_admins or 0) <= 1:
                raise AppError(
                    409,
                    "LAST_ADMIN",
                    "The last active administrator cannot lose the admin role.",
                )
        user.role = new_role
        user.token_version += 1

    if "department" in changes:
        user.department = _trim_optional(changes["department"])
    if "roll_number" in changes:
        user.roll_number = _trim_optional(changes["roll_number"])
    if "employee_id" in changes:
        user.employee_id = _trim_optional(changes["employee_id"])

    validate_role_fields(user.role, user.roll_number, user.employee_id)
    _ensure_unique(
        db,
        roll_number=user.roll_number if "roll_number" in changes else None,
        employee_id=user.employee_id if "employee_id" in changes else None,
        exclude_user_id=user.id,
    )

    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(409, "CONFLICT", "The user could not be updated.") from exc

    write_audit(
        db,
        actor_id=actor.id,
        action="USER_UPDATED",
        entity_type="user",
        entity_id=user.id,
        details={"fields": sorted(changes)},
        request=request,
    )
    if role_changed:
        write_audit(
            db,
            actor_id=actor.id,
            action="USER_ROLE_CHANGED",
            entity_type="user",
            entity_id=user.id,
            details={"from": old_role.value, "to": new_role.value},
            request=request,
        )
    return user


def deactivate_user(
    db: Session,
    *,
    user: User,
    actor: User,
    request: Request | None = None,
) -> User:
    if not user.is_active:
        return user

    if user.role is UserRole.ADMIN:
        active_admins = db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.role == UserRole.ADMIN, User.is_active.is_(True))
        )
        if (active_admins or 0) <= 1:
            raise AppError(
                409,
                "LAST_ADMIN",
                "The last active administrator cannot be deactivated.",
            )

    user.is_active = False
    user.token_version += 1
    revoke_user_tokens(db, user.id, "ADMIN_REVOKED")
    write_audit(
        db,
        actor_id=actor.id,
        action="USER_DEACTIVATED",
        entity_type="user",
        entity_id=user.id,
        request=request,
    )
    db.flush()
    return user


def activate_user(
    db: Session,
    *,
    user: User,
    actor: User,
    request: Request | None = None,
) -> User:
    if user.is_active:
        return user

    user.is_active = True
    write_audit(
        db,
        actor_id=actor.id,
        action="USER_ACTIVATED",
        entity_type="user",
        entity_id=user.id,
        request=request,
    )
    db.flush()
    return user


def reset_password(
    db: Session,
    *,
    user: User,
    actor: User,
    request: Request | None = None,
) -> str:
    temporary_password = generate_temporary_password()
    user.password_hash = hash_password(temporary_password)
    user.token_version += 1
    revoke_user_tokens(db, user.id, "ADMIN_REVOKED")
    user.updated_at = utcnow()
    write_audit(
        db,
        actor_id=actor.id,
        action="PASSWORD_RESET",
        entity_type="user",
        entity_id=user.id,
        request=request,
    )
    db.flush()
    return temporary_password
