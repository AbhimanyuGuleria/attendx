from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_auth_context
from app.core.config import settings
from app.core.rate_limit import client_ip, enforce_rate_limit
from app.db.session import get_db
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginDevice,
    LoginRequest,
    LoginResponse,
    LogoutRequest,
    RefreshRequest,
    RefreshResponse,
    RegisterRequest,
    RegisterResponse,
    UserPublic,
)
from app.services.auth import (
    change_password,
    login,
    logout,
    normalize_email,
    register_student,
    rotate_refresh_token,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a student account",
)
def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> RegisterResponse:
    enforce_rate_limit(
        scope="auth.register.ip",
        key=client_ip(request),
        limit=settings.register_rate_limit_per_hour,
        window_seconds=3600,
    )
    user, tokens = register_student(db, payload, request=request)
    db.commit()

    return RegisterResponse(
        user=UserPublic.model_validate(user),
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
        expires_in=tokens.expires_in,
    )


@router.post(
    "/login",
    response_model=LoginResponse,
    summary="Authenticate and optionally bind an installation",
)
def login_endpoint(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> LoginResponse:
    enforce_rate_limit(
        scope="auth.login.ip",
        key=client_ip(request),
        limit=settings.login_rate_limit_per_minute,
        window_seconds=60,
    )
    email = normalize_email(str(payload.email))
    enforce_rate_limit(
        scope="auth.login.email",
        key=email,
        limit=settings.login_rate_limit_per_minute,
        window_seconds=60,
    )

    result = login(
        db,
        email=email,
        password=payload.password,
        device=payload.device,
        request=request,
    )
    db.commit()

    device = None
    if result.device is not None:
        device = LoginDevice(id=result.device.id, is_new=result.device_is_new)

    return LoginResponse(
        access_token=result.tokens.access_token,
        refresh_token=result.tokens.refresh_token,
        expires_in=result.tokens.expires_in,
        user=result.user,
        device=device,
    )


@router.post(
    "/refresh",
    response_model=RefreshResponse,
    summary="Rotate a refresh token",
)
def refresh(
    payload: RefreshRequest,
    request: Request,
    x_installation_id: Annotated[str | None, Header(alias="X-Installation-Id")] = None,
    db: Session = Depends(get_db),
) -> RefreshResponse:
    enforce_rate_limit(
        scope="auth.refresh.ip",
        key=client_ip(request),
        limit=settings.refresh_rate_limit_per_minute,
        window_seconds=60,
    )
    result = rotate_refresh_token(
        db,
        raw_refresh_token=payload.refresh_token,
        installation_id=x_installation_id,
        request=request,
    )
    db.commit()

    return RefreshResponse(
        access_token=result.tokens.access_token,
        refresh_token=result.tokens.refresh_token,
        expires_in=result.tokens.expires_in,
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Revoke the refresh-token family",
)
def logout_endpoint(
    payload: LogoutRequest,
    request: Request,
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> Response:
    logout(
        db,
        user=context.user,
        raw_refresh_token=payload.refresh_token,
        request=request,
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/me",
    response_model=UserPublic,
    summary="Current user profile",
)
def me(context: AuthContext = Depends(get_auth_context)) -> UserPublic:
    return UserPublic.model_validate(context.user)


@router.post(
    "/change-password",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Change password and revoke all sessions",
)
def change_password_endpoint(
    payload: ChangePasswordRequest,
    request: Request,
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> Response:
    enforce_rate_limit(
        scope="auth.change_password.user",
        key=str(context.user.id),
        limit=settings.change_password_rate_limit_per_hour,
        window_seconds=3600,
    )
    change_password(
        db,
        user=context.user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        request=request,
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

