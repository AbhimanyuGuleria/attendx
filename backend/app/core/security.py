from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import settings

password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)

# Used only to equalise the cost of a login for an unknown email.
DUMMY_PASSWORD_HASH = password_hasher.hash("attendx-dummy-password-not-used")


class TokenError(Exception):
    """Raised when an access token is missing, malformed or expired."""


@dataclass(frozen=True)
class AccessTokenClaims:
    user_id: uuid.UUID
    role: str
    token_version: int
    jti: uuid.UUID
    expires_at: datetime
    device_id: uuid.UUID | None = None


def utcnow() -> datetime:
    return datetime.now(UTC)


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    try:
        return password_hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return True


def validate_password_strength(password: str) -> None:
    if len(password) < settings.password_min_length:
        raise ValueError(
            f"Password must be at least {settings.password_min_length} characters."
        )
    if len(password) > settings.password_max_length:
        raise ValueError(
            f"Password must be at most {settings.password_max_length} characters."
        )
    if password.strip() != password:
        raise ValueError("Password must not start or end with whitespace.")
    if not any(char.isalpha() for char in password) or not any(
        char.isdigit() for char in password
    ):
        raise ValueError("Password must contain at least one letter and one number.")


def create_access_token(
    *,
    user_id: uuid.UUID,
    role: str,
    token_version: int,
    device_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> str:
    issued_at = now or utcnow()
    expires_at = issued_at + timedelta(minutes=settings.access_token_minutes)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "role": role,
        "ver": token_version,
        "iat": int(issued_at.timestamp()),
        "exp": int(expires_at.timestamp()),
        "jti": str(uuid.uuid4()),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
    }
    if device_id is not None:
        payload["dev"] = str(device_id)
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> AccessTokenClaims:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
            options={"require": ["sub", "role", "ver", "iat", "exp", "jti", "iss", "aud"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenError("ACCESS_TOKEN_EXPIRED") from exc
    except jwt.InvalidTokenError as exc:
        raise TokenError("ACCESS_TOKEN_INVALID") from exc

    try:
        user_id = uuid.UUID(str(payload["sub"]))
        jti = uuid.UUID(str(payload["jti"]))
        token_version = int(payload["ver"])
        role = str(payload["role"])
        expires_at = datetime.fromtimestamp(int(payload["exp"]), tz=UTC)
        device_id = uuid.UUID(str(payload["dev"])) if payload.get("dev") else None
    except (KeyError, TypeError, ValueError) as exc:
        raise TokenError("ACCESS_TOKEN_INVALID") from exc

    return AccessTokenClaims(
        user_id=user_id,
        role=role,
        token_version=token_version,
        jti=jti,
        expires_at=expires_at,
        device_id=device_id,
    )


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hash_installation_id(installation_id: uuid.UUID | str) -> str:
    return hashlib.sha256(str(installation_id).lower().encode("utf-8")).hexdigest()


def canonical_payload_hash(payload: Mapping[str, Any]) -> str:
    canonical = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def generate_temporary_password(length: int = 20) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%"
    while True:
        password = "".join(secrets.choice(alphabet) for _ in range(length))
        try:
            validate_password_strength(password)
        except ValueError:
            continue
        return password
