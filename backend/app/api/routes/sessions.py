from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    PaginationParams,
    get_auth_context,
    page_count,
    require_roles,
)
from app.db.session import get_db
from app.models.enums import AttemptDecision, SessionStatus, UserRole
from app.schemas.attendance import SessionAttemptItem, SessionAttendanceResponse
from app.schemas.common import Page
from app.schemas.sessions import (
    ActiveSessionItem,
    SessionClassBrief,
    SessionCreateRequest,
    SessionFacultyBrief,
    SessionItem,
)
from app.services.attendance import (
    get_session_attendance,
    get_session_for_faculty_admin,
    list_session_attempts,
)
from app.services.sessions import (
    ActiveSessionRecord,
    SessionRecord,
    cancel_session,
    close_session,
    create_session,
    get_session_record,
    get_session_with_access,
    list_active_sessions,
    list_sessions,
    open_session,
)

router = APIRouter(prefix="/sessions", tags=["sessions"])


def _data(record: SessionRecord) -> dict:
    attendance_session = record.attendance_session
    return {
        "id": attendance_session.id,
        "class_": SessionClassBrief(
            id=record.course.id, code=record.course.code, name=record.course.name
        ),
        "faculty": SessionFacultyBrief(
            id=record.faculty.id, full_name=record.faculty.full_name
        ),
        "title": attendance_session.title,
        "starts_at": attendance_session.starts_at,
        "ends_at": attendance_session.ends_at,
        "status": attendance_session.status,
        "latitude": record.latitude,
        "longitude": record.longitude,
        "radius_m": attendance_session.radius_m_snapshot,
        "opened_at": attendance_session.opened_at,
        "closed_at": attendance_session.closed_at,
        "cancelled_at": attendance_session.cancelled_at,
    }


def _item(record: SessionRecord) -> SessionItem:
    return SessionItem(**_data(record))


def _active_item(active: ActiveSessionRecord) -> ActiveSessionItem:
    return ActiveSessionItem(
        **_data(active.record),
        my_attendance_status=active.my_attendance_status,
        server_time=active.server_time,
    )


@router.post(
    "",
    response_model=SessionItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a scheduled session for an assigned class",
)
def create_session_endpoint(
    payload: SessionCreateRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.FACULTY)),
    db: Session = Depends(get_db),
) -> SessionItem:
    record = create_session(db, payload, actor=context.user, request=request)
    item = _item(record)
    db.commit()
    return item


@router.get(
    "",
    response_model=Page[SessionItem],
    summary="List sessions visible to faculty or an administrator",
)
def list_sessions_endpoint(
    class_id: uuid.UUID | None = Query(default=None),
    session_status: SessionStatus | None = Query(default=None, alias="status"),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(require_roles(UserRole.FACULTY, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Page[SessionItem]:
    records, total = list_sessions(
        db,
        actor=context.user,
        class_id=class_id,
        status=session_status,
        from_date=from_date,
        to_date=to_date,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[SessionItem](
        items=[_item(record) for record in records],
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.get(
    "/active",
    response_model=Page[ActiveSessionItem],
    summary="List sessions available to check in now",
)
def list_active_sessions_endpoint(
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(
        require_roles(UserRole.STUDENT, UserRole.FACULTY)
    ),
    db: Session = Depends(get_db),
) -> Page[ActiveSessionItem]:
    records, total = list_active_sessions(
        db,
        actor=context.user,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[ActiveSessionItem](
        items=[_active_item(record) for record in records],
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.get(
    "/{session_id}",
    response_model=SessionItem,
    summary="Get session details",
)
def get_session_endpoint(
    session_id: uuid.UUID,
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> SessionItem:
    record = get_session_with_access(db, session_id, actor=context.user)
    return _item(record)


@router.get(
    "/{session_id}/attendance",
    response_model=SessionAttendanceResponse,
    summary="List session attendance for faculty review",
)
def get_session_attendance_endpoint(
    session_id: uuid.UUID,
    context: AuthContext = Depends(require_roles(UserRole.FACULTY, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SessionAttendanceResponse:
    record = get_session_for_faculty_admin(db, session_id, actor=context.user)
    return get_session_attendance(db, record)


@router.get(
    "/{session_id}/attempts",
    response_model=Page[SessionAttemptItem],
    summary="List all check-in attempts for a session",
)
def list_session_attempts_endpoint(
    session_id: uuid.UUID,
    decision: AttemptDecision | None = Query(default=None),
    student_id: uuid.UUID | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(require_roles(UserRole.FACULTY, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Page[SessionAttemptItem]:
    record = get_session_for_faculty_admin(db, session_id, actor=context.user)
    items, total = list_session_attempts(
        db,
        session_id=record.attendance_session.id,
        decision=decision,
        student_id=student_id,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[SessionAttemptItem](
        items=items,
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.post(
    "/{session_id}/open",
    response_model=SessionItem,
    summary="Open a scheduled session",
)
def open_session_endpoint(
    session_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.FACULTY)),
    db: Session = Depends(get_db),
) -> SessionItem:
    record = get_session_record(db, session_id)
    record = open_session(db, record, actor=context.user, request=request)
    item = _item(record)
    db.commit()
    return item


@router.post(
    "/{session_id}/close",
    response_model=SessionItem,
    summary="Close an open session",
)
def close_session_endpoint(
    session_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.FACULTY)),
    db: Session = Depends(get_db),
) -> SessionItem:
    record = get_session_record(db, session_id)
    record = close_session(db, record, actor=context.user, request=request)
    item = _item(record)
    db.commit()
    return item


@router.post(
    "/{session_id}/cancel",
    response_model=SessionItem,
    summary="Cancel a scheduled or empty open session",
)
def cancel_session_endpoint(
    session_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.FACULTY)),
    db: Session = Depends(get_db),
) -> SessionItem:
    record = get_session_record(db, session_id)
    record = cancel_session(db, record, actor=context.user, request=request)
    item = _item(record)
    db.commit()
    return item
