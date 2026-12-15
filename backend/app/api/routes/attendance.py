from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    PaginationParams,
    get_auth_context,
    page_count,
    require_roles,
)
from app.core.config import settings
from app.core.errors import error_body
from app.core.rate_limit import enforce_rate_limit
from app.db.session import get_db
from app.models.enums import AttendanceStatus, UserRole
from app.schemas.attendance import (
    AttendanceHistoryItem,
    AttendanceReviewRequest,
    AttendanceReviewResponse,
    CheckInRequest,
    CheckInResponse,
    ManualAttendanceRequest,
    ManualAttendanceResponse,
)
from app.schemas.common import Page
from app.schemas.reports import StudentSummaryResponse
from app.services.attendance import (
    check_in,
    list_attendance_history,
    record_manual_attendance,
    review_attendance,
)
from app.services.reports import get_student_summary

router = APIRouter(prefix="/attendance", tags=["attendance"])


@router.post(
    "/check-in",
    response_model=CheckInResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a device-bound GPS check-in",
    responses={
        202: {
            "model": CheckInResponse,
            "description": "Saved for faculty review",
        },
        409: {"description": "Duplicate attendance or reused request ID"},
        422: {"description": "Rejected by a business validation rule"},
    },
)
def check_in_endpoint(
    payload: CheckInRequest,
    request: Request,
    response: Response,
    x_installation_id: Annotated[
        str | None, Header(alias="X-Installation-Id")
    ] = None,
    context: AuthContext = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
) -> CheckInResponse | JSONResponse:
    enforce_rate_limit(
        scope="attendance.checkin.user",
        key=str(context.user.id),
        limit=settings.check_in_rate_limit_per_minute,
        window_seconds=60,
    )

    result = check_in(
        db,
        payload,
        actor=context.user,
        claims=context.claims,
        installation_id=x_installation_id,
        request=request,
    )
    db.commit()

    if result.error is not None:
        return JSONResponse(
            status_code=result.status_code,
            content=error_body(
                code=result.error.code,
                message=result.error.message,
                request_id=getattr(request.state, "request_id", "unknown"),
                details=result.error.details,
            ),
        )

    response.status_code = result.status_code
    assert result.response is not None
    return result.response


@router.post(
    "/manual",
    response_model=ManualAttendanceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record faculty-verified manual attendance",
    responses={
        403: {"description": "Not the assigned faculty or student not enrolled"},
        409: {"description": "Session is not open or attendance already exists"},
        422: {"description": "Outside the manual grace window"},
    },
)
def record_manual_attendance_endpoint(
    payload: ManualAttendanceRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.FACULTY)),
    db: Session = Depends(get_db),
) -> ManualAttendanceResponse:
    enforce_rate_limit(
        scope="attendance.manual.user",
        key=str(context.user.id),
        limit=settings.manual_attendance_rate_limit_per_minute,
        window_seconds=60,
    )
    result = record_manual_attendance(
        db,
        payload,
        actor=context.user,
        request=request,
    )
    db.commit()
    return result


@router.get(
    "/me/summary",
    response_model=StudentSummaryResponse,
    summary="Get the current student's attendance summary",
)
def student_summary_endpoint(
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    context: AuthContext = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
) -> StudentSummaryResponse:
    return get_student_summary(
        db,
        actor=context.user,
        from_date=from_date,
        to_date=to_date,
    )


@router.get(
    "/history",
    response_model=Page[AttendanceHistoryItem],
    summary="List attendance history visible to the current user",
)
def attendance_history_endpoint(
    class_id: uuid.UUID | None = Query(default=None),
    session_id: uuid.UUID | None = Query(default=None),
    student_id: uuid.UUID | None = Query(default=None),
    attendance_status: AttendanceStatus | None = Query(default=None, alias="status"),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> Page[AttendanceHistoryItem]:
    items, total = list_attendance_history(
        db,
        actor=context.user,
        class_id=class_id,
        session_id=session_id,
        student_id=student_id,
        status=attendance_status,
        from_date=from_date,
        to_date=to_date,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[AttendanceHistoryItem](
        items=items,
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.post(
    "/{attendance_id}/review",
    response_model=AttendanceReviewResponse,
    summary="Approve or reject flagged attendance",
    responses={
        403: {"description": "Not the assigned faculty or an administrator"},
        404: {"description": "Attendance not found"},
        409: {"description": "Attendance is not flagged for review"},
    },
)
def review_attendance_endpoint(
    attendance_id: uuid.UUID,
    payload: AttendanceReviewRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.FACULTY, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AttendanceReviewResponse:
    enforce_rate_limit(
        scope="attendance.review.user",
        key=str(context.user.id),
        limit=settings.attendance_review_rate_limit_per_minute,
        window_seconds=60,
    )
    result = review_attendance(
        db,
        attendance_id,
        payload,
        actor=context.user,
        request=request,
    )
    db.commit()
    return result
