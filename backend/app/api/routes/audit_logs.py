from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    PaginationParams,
    page_count,
    require_roles,
)
from app.db.session import get_db
from app.models.enums import UserRole
from app.schemas.audit import AuditLogItem
from app.schemas.common import Page
from app.services.audit import get_audit_log, list_audit_logs

router = APIRouter(prefix="/audit-logs", tags=["audit-logs"])


@router.get(
    "",
    response_model=Page[AuditLogItem],
    summary="List audit logs",
)
def list_audit_logs_endpoint(
    action: str | None = Query(default=None, max_length=80),
    actor_id: uuid.UUID | None = Query(default=None),
    entity_type: str | None = Query(default=None, max_length=40),
    entity_id: uuid.UUID | None = Query(default=None),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Page[AuditLogItem]:
    items, total = list_audit_logs(
        db,
        action=action,
        actor_id=actor_id,
        entity_type=entity_type,
        entity_id=entity_id,
        from_date=from_date,
        to_date=to_date,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[AuditLogItem](
        items=items,
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.get(
    "/{audit_id}",
    response_model=AuditLogItem,
    summary="Get one audit log event",
)
def get_audit_log_endpoint(
    audit_id: int,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AuditLogItem:
    return get_audit_log(db, audit_id)
