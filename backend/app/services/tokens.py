from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, generate_refresh_token, hash_token
from app.models.auth import RefreshToken, User


def utcnow() -> datetime:
    return datetime.now(UTC)


def role_value(user: User) -> str:
    return user.role.value if hasattr(user.role, "value") else str(user.role)


def as_aware_utc(value: datetime) -> datetime:
    """Normalize a datetime read from a database driver to aware UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


@dataclass(frozen=True)
class IssuedTokens:
    access_token: str
    refresh_token: str
    refresh_token_id: uuid.UUID
    family_id: uuid.UUID
    expires_in: int


def issue_token_pair(
    db: Session,
    user: User,
    *,
    device_id: uuid.UUID | None = None,
    family_id: uuid.UUID | None = None,
    parent_id: uuid.UUID | None = None,
    issued_at: datetime | None = None,
    created_ip: str | None = None,
    user_agent: str | None = None,
) -> IssuedTokens:
    now = issued_at or utcnow()
    raw_refresh_token = generate_refresh_token()
    refresh_token = RefreshToken(
        user_id=user.id,
        device_id=device_id,
        family_id=family_id or uuid.uuid4(),
        parent_id=parent_id,
        token_hash=hash_token(raw_refresh_token),
        issued_at=now,
        expires_at=now + timedelta(days=settings.refresh_token_days),
        created_ip=created_ip,
        user_agent=user_agent,
    )
    db.add(refresh_token)
    db.flush()

    access_token = create_access_token(
        user_id=user.id,
        role=role_value(user),
        token_version=user.token_version,
        device_id=device_id,
        now=now,
    )
    return IssuedTokens(
        access_token=access_token,
        refresh_token=raw_refresh_token,
        refresh_token_id=refresh_token.id,
        family_id=refresh_token.family_id,
        expires_in=settings.access_token_minutes * 60,
    )


def revoke_family(
    db: Session,
    family_id: uuid.UUID,
    reason: str,
    *,
    revoked_at: datetime | None = None,
) -> None:
    now = revoked_at or utcnow()
    db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.family_id == family_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now, revoked_reason=reason)
        .execution_options(synchronize_session=False)
    )


def revoke_user_tokens(
    db: Session,
    user_id: uuid.UUID,
    reason: str,
    *,
    revoked_at: datetime | None = None,
) -> None:
    now = revoked_at or utcnow()
    db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now, revoked_reason=reason)
        .execution_options(synchronize_session=False)
    )


def revoke_device_tokens(
    db: Session,
    device_id: uuid.UUID,
    reason: str,
    *,
    revoked_at: datetime | None = None,
) -> None:
    now = revoked_at or utcnow()
    db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.device_id == device_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now, revoked_reason=reason)
        .execution_options(synchronize_session=False)
    )
