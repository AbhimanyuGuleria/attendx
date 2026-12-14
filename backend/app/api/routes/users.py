from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy import func, or_, select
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
from app.models.auth import User
from app.models.enums import UserRole
from app.schemas.common import Page
from app.schemas.user import (
    TemporaryPasswordResponse,
    UserCreateRequest,
    UserSummaryItem,
    UserUpdateRequest,
)
from app.services.users import (
    activate_user,
    create_user,
    deactivate_user,
    get_user,
    reset_password,
    update_user,
)

router = APIRouter(prefix="/users", tags=["users"])


def _is_admin(context: AuthContext) -> bool:
    role = context.user.role
    value = role.value if hasattr(role, "value") else str(role)
    return value == UserRole.ADMIN.value


@router.get(
    "",
    response_model=Page[UserSummaryItem],
    summary="List and search users",
)
def list_users(
    role: UserRole | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    is_active: bool | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Page[UserSummaryItem]:
    conditions = []
    if role is not None:
        conditions.append(User.role == role)
    if is_active is not None:
        conditions.append(User.is_active.is_(is_active))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                User.email.ilike(pattern),
                User.full_name.ilike(pattern),
                User.roll_number.ilike(pattern),
                User.employee_id.ilike(pattern),
            )
        )

    total = (
        db.scalar(select(func.count()).select_from(User).where(*conditions)) or 0
    )
    users = db.scalars(
        select(User)
        .where(*conditions)
        .order_by(User.created_at.desc())
        .offset((pagination.page - 1) * pagination.page_size)
        .limit(pagination.page_size)
    ).all()

    return Page[UserSummaryItem](
        items=[UserSummaryItem.model_validate(user) for user in users],
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.post(
    "",
    response_model=UserSummaryItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a user account",
)
def create_user_endpoint(
    payload: UserCreateRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserSummaryItem:
    user = create_user(db, payload, actor=context.user, request=request)
    db.commit()
    return UserSummaryItem.model_validate(user)


@router.get(
    "/{user_id}",
    response_model=UserSummaryItem,
    summary="Get a user profile",
)
def get_user_endpoint(
    user_id: uuid.UUID,
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> UserSummaryItem:
    if not _is_admin(context) and context.user.id != user_id:
        raise AppError(404, "NOT_FOUND", "User not found.")
    user = get_user(db, user_id)
    return UserSummaryItem.model_validate(user)


@router.patch(
    "/{user_id}",
    response_model=UserSummaryItem,
    summary="Update a user profile",
)
def update_user_endpoint(
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    request: Request,
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> UserSummaryItem:
    admin = _is_admin(context)
    if not admin and context.user.id != user_id:
        raise AppError(404, "NOT_FOUND", "User not found.")
    target = get_user(db, user_id)
    user = update_user(
        db,
        user=target,
        payload=payload,
        actor=context.user,
        actor_is_admin=admin,
        request=request,
    )
    db.commit()
    return UserSummaryItem.model_validate(user)


@router.post(
    "/{user_id}/deactivate",
    response_model=UserSummaryItem,
    summary="Deactivate a user account",
)
def deactivate_user_endpoint(
    user_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserSummaryItem:
    target = get_user(db, user_id)
    user = deactivate_user(db, user=target, actor=context.user, request=request)
    db.commit()
    return UserSummaryItem.model_validate(user)


@router.post(
    "/{user_id}/activate",
    response_model=UserSummaryItem,
    summary="Reactivate a user account",
)
def activate_user_endpoint(
    user_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserSummaryItem:
    target = get_user(db, user_id)
    user = activate_user(db, user=target, actor=context.user, request=request)
    db.commit()
    return UserSummaryItem.model_validate(user)


@router.post(
    "/{user_id}/reset-password",
    response_model=TemporaryPasswordResponse,
    summary="Generate a one-time temporary password",
)
def reset_password_endpoint(
    user_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> TemporaryPasswordResponse:
    target = get_user(db, user_id)
    temporary_password = reset_password(
        db, user=target, actor=context.user, request=request
    )
    db.commit()
    return TemporaryPasswordResponse(temporary_password=temporary_password)
