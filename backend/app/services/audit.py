from __future__ import annotations

import ipaddress
import uuid

from fastapi import Request
from sqlalchemy.orm import Session

from app.models.audit import AuditLog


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
