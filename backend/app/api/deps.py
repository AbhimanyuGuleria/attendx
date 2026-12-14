from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import AccessTokenClaims, TokenError, decode_access_token
from app.db.session import get_db
from app.models.auth import User
from app.models.enums import UserRole

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthContext:
    user: User
    claims: AccessTokenClaims
    token: str


def get_auth_context(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContext:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(
            401,
            "AUTH_TOKEN_INVALID",
            "Authentication is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        claims = decode_access_token(credentials.credentials)
    except TokenError as exc:
        code = str(exc)
        message = (
            "Access token has expired."
            if code == "ACCESS_TOKEN_EXPIRED"
            else "Access token is invalid."
        )
        raise AppError(
            401,
            "AUTH_TOKEN_EXPIRED" if code == "ACCESS_TOKEN_EXPIRED" else "AUTH_TOKEN_INVALID",
            message,
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = db.get(User, claims.user_id)
    if user is None:
        raise AppError(
            401,
            "AUTH_TOKEN_INVALID",
            "Access token is invalid.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user.token_version != claims.token_version:
        raise AppError(
            401,
            "AUTH_TOKEN_INVALID",
            "Access token is no longer valid. Sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise AppError(403, "USER_INACTIVE", "This account is inactive.")

    expected_role = user.role.value if hasattr(user.role, "value") else str(user.role)
    if claims.role != expected_role:
        raise AppError(
            401,
            "AUTH_TOKEN_INVALID",
            "Access token is no longer valid. Sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return AuthContext(user=user, claims=claims, token=credentials.credentials)


def get_current_user(context: AuthContext = Depends(get_auth_context)) -> User:
    return context.user


def require_roles(*roles: UserRole):
    allowed = {role.value for role in roles}

    def dependency(context: AuthContext = Depends(get_auth_context)) -> AuthContext:
        current = (
            context.user.role.value
            if hasattr(context.user.role, "value")
            else str(context.user.role)
        )
        if current not in allowed:
            raise AppError(
                403,
                "AUTH_FORBIDDEN",
                "You do not have permission to perform this action.",
            )
        return context

    return dependency


class PaginationParams:
    def __init__(
        self,
        page: int = Query(1, ge=1, description="1-based page number"),
        page_size: int = Query(20, ge=1, le=100, description="Items per page (max 100)"),
    ) -> None:
        self.page = page
        self.page_size = page_size


def page_count(total: int, page_size: int) -> int:
    if total <= 0:
        return 0
    return (total + page_size - 1) // page_size
