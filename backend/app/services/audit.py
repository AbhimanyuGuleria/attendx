from __future__ import annotations

import ipaddress
import uuid
from datetime import UTC, date, datetime, time, timedelta

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.audit import AuditLog
from app.models.auth import User
from app.schemas.audit import AuditActorBrief, AuditLogItem


def request_ip(request: Request | None) -> str | None:
    if request is None or request.client is None:
        return None
    try:
        return str(ipaddress.ip_address(request.client.host))
    except ValueError:
        # Synthetic clients (for example Starlette's TestClient) can report a
        # non-IP host such as "testclient". PostgreSQL INET columns reject it.
        return None


def request_user_agent(request: Request | None) -> str | None:
    if request is None:
        return None
    value = request.headers.get("user-agent")
    return value[:1024] if value else None


def request_identifier(request: Request | None) -> uuid.UUID | None:
    if request is None:
        return None
    value = getattr(request.state, "request_id", None)
    if not value:
        return None
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None


def write_audit(
    db: Session,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | None = None,
    details: dict[str, object] | None = None,
    request: Request | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        request_id=request_identifier(request),
        details=details or {},
        ip_address=request_ip(request),
        user_agent=request_user_agent(request),
    )
    db.add(entry)
    return entry


def _audit_item(entry: AuditLog, actor: User | None) -> AuditLogItem:
    return AuditLogItem(
        id=entry.id,
        actor=(
            AuditActorBrief(
                id=actor.id,
                full_name=actor.full_name,
                email=actor.email,
            )
            if actor is not None
            else None
        ),
        actor_id=entry.actor_id,
        action=entry.action,
        entity_type=entry.entity_type,
        entity_id=entry.entity_id,
        request_id=entry.request_id,
        details=dict(entry.details or {}),
        ip_address=str(entry.ip_address) if entry.ip_address else None,
        user_agent=entry.user_agent,
        created_at=entry.created_at,
    )


def list_audit_logs(
    db: Session,
    *,
    action: str | None,
    actor_id: uuid.UUID | None,
    entity_type: str | None,
    entity_id: uuid.UUID | None,
    from_date: date | None,
    to_date: date | None,
    offset: int,
    limit: int,
) -> tuple[list[AuditLogItem], int]:
    if from_date is not None and to_date is not None and to_date < from_date:
        raise AppError(
            422, "VALIDATION_ERROR", "to_date must not be before from_date."
        )

    conditions = []
    if action:
        conditions.append(AuditLog.action == action)
    if actor_id is not None:
        conditions.append(AuditLog.actor_id == actor_id)
    if entity_type:
        conditions.append(AuditLog.entity_type == entity_type)
    if entity_id is not None:
        conditions.append(AuditLog.entity_id == entity_id)
    if from_date is not None:
        conditions.append(
            AuditLog.created_at
            >= datetime.combine(from_date, time.min, tzinfo=UTC)
        )
    if to_date is not None:
        conditions.append(
            AuditLog.created_at
            < datetime.combine(to_date + timedelta(days=1), time.min, tzinfo=UTC)
        )

    total = (
        db.scalar(
            select(func.count()).select_from(AuditLog).where(*conditions)
        )
        or 0
    )
    rows = db.execute(
        select(AuditLog, User)
        .outerjoin(User, User.id == AuditLog.actor_id)
        .where(*conditions)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [_audit_item(entry, actor) for entry, actor in rows], total


def get_audit_log(db: Session, audit_id: int) -> AuditLogItem:
    row = db.execute(
        select(AuditLog, User)
        .outerjoin(User, User.id == AuditLog.actor_id)
        .where(AuditLog.id == audit_id)
    ).one_or_none()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Audit log not found.")
    entry, actor = row
    return _audit_item(entry, actor)
