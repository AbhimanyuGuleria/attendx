from __future__ import annotations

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
from app.models.enums import AttemptDecision, UserRole
from app.schemas.common import Page
from app.schemas.reports import AdminOverviewResponse, SuspiciousAttemptItem
from app.services.reports import get_admin_overview, list_suspicious_attempts

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Get administrator overview counts",
)
def admin_overview_endpoint(
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    return get_admin_overview(db)


@router.get(
    "/suspicious-attempts",
    response_model=Page[SuspiciousAttemptItem],
    summary="List suspicious GPS attempts",
)
def suspicious_attempts_endpoint(
    decision: AttemptDecision | None = Query(default=None),
    mock: bool | None = Query(default=None),
    min_risk_score: int | None = Query(default=None, ge=0, le=100),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Page[SuspiciousAttemptItem]:
    items, total = list_suspicious_attempts(
        db,
        decision=decision,
        mock=mock,
        min_risk_score=min_risk_score,
        from_date=from_date,
        to_date=to_date,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[SuspiciousAttemptItem](
        items=items,
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )
