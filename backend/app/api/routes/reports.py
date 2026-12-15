from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_auth_context, require_roles
from app.db.session import get_db
from app.models.enums import AttendanceStatus, UserRole
from app.schemas.reports import ClassReportResponse, StudentReportResponse
from app.services.reports import (
    attendance_history_csv,
    class_report_csv,
    get_class_report,
    get_student_report,
    session_attendance_csv,
)

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get(
    "/class/{class_id}",
    response_model=ClassReportResponse,
    summary="Get a class attendance report",
)
def class_report_endpoint(
    class_id: uuid.UUID,
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    context: AuthContext = Depends(
        require_roles(UserRole.FACULTY, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
) -> ClassReportResponse:
    return get_class_report(
        db,
        class_id,
        actor=context.user,
        from_date=from_date,
        to_date=to_date,
    )


@router.get(
    "/class/{class_id}/csv",
    summary="Download a class attendance report as CSV",
)
def class_report_csv_endpoint(
    class_id: uuid.UUID,
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    context: AuthContext = Depends(
        require_roles(UserRole.FACULTY, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
) -> Response:
    report = get_class_report(
        db,
        class_id,
        actor=context.user,
        from_date=from_date,
        to_date=to_date,
    )
    filename = f"attendx-class-{report.class_.code}-{class_id}.csv".replace(
        "/", "-"
    )
    return class_report_csv(report, filename)


@router.get(
    "/student/{student_id}",
    response_model=StudentReportResponse,
    summary="Get a student attendance report",
)
def student_report_endpoint(
    student_id: uuid.UUID,
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> StudentReportResponse:
    return get_student_report(
        db,
        student_id,
        actor=context.user,
        from_date=from_date,
        to_date=to_date,
    )


@router.get(
    "/session/{session_id}/csv",
    summary="Download session attendance as CSV",
)
def session_report_csv_endpoint(
    session_id: uuid.UUID,
    context: AuthContext = Depends(
        require_roles(UserRole.FACULTY, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
) -> Response:
    return session_attendance_csv(db, session_id, actor=context.user)


@router.get(
    "/attendance.csv",
    summary="Download filtered attendance history as CSV",
)
def attendance_csv_endpoint(
    class_id: uuid.UUID | None = Query(default=None),
    session_id: uuid.UUID | None = Query(default=None),
    student_id: uuid.UUID | None = Query(default=None),
    attendance_status: AttendanceStatus | None = Query(
        default=None, alias="status"
    ),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    return attendance_history_csv(
        db,
        actor=context.user,
        class_id=class_id,
        session_id=session_id,
        student_id=student_id,
        status=attendance_status,
        from_date=from_date,
        to_date=to_date,
    )
