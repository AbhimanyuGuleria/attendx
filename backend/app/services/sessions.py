from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

from fastapi import Request
from geoalchemy2.elements import WKTElement
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.academic import CourseClass, Enrollment
from app.models.attendance import Attendance
from app.models.auth import User
from app.models.enums import (
    AttendanceStatus,
    EnrollmentStatus,
    SessionStatus,
    UserRole,
)
from app.models.session import Session as AttendanceSession
from app.schemas.sessions import SessionCreateRequest
from app.services.audit import write_audit
from app.services.classes import enum_value, get_class_record
from app.services.geofences import get_geofence_with_coordinates
from app.services.tokens import as_aware_utc, utcnow

_WKT_POINT = re.compile(
    r"POINT\s*\(\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s+"
    r"([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s*\)"
)


@dataclass(frozen=True)
class SessionRecord:
    attendance_session: AttendanceSession
    course: CourseClass
    faculty: User
    latitude: float
    longitude: float


@dataclass(frozen=True)
class ActiveSessionRecord:
    record: SessionRecord
    my_attendance_status: AttendanceStatus | None
    server_time: datetime


def _is_postgres(db: Session) -> bool:
    return db.get_bind().dialect.name == "postgresql"


def _parse_wkt_center(value: object) -> tuple[float, float]:
    match = _WKT_POINT.search(str(value))
    if match is None:
        raise RuntimeError("Stored session centre is not a valid WKT point.")
    longitude = float(match.group(1))
    latitude = float(match.group(2))
    return latitude, longitude


def _center_value(db: Session, latitude: float, longitude: float) -> object:
    if _is_postgres(db):
        return WKTElement(f"POINT({longitude} {latitude})", srid=4326)
    return f"POINT({longitude} {latitude})"


def _record_statement(db: Session):  # type: ignore[no-untyped-def]
    columns: list[object] = [AttendanceSession, CourseClass, User]
    if _is_postgres(db):
        # ST_X/ST_Y do not accept geography directly, hence ST_GeomFromEWKB.
        columns.extend(
            [
                func.ST_Y(func.ST_GeomFromEWKB(AttendanceSession.center_snapshot)).label(
                    "latitude"
                ),
                func.ST_X(func.ST_GeomFromEWKB(AttendanceSession.center_snapshot)).label(
                    "longitude"
                ),
            ]
        )
    return (
        select(*columns)
        .join(CourseClass, CourseClass.id == AttendanceSession.class_id)
        .join(User, User.id == AttendanceSession.faculty_id)
    )


def _transform_rows(db: Session, rows: list[tuple]) -> list[SessionRecord]:  # type: ignore[type-arg]
    records: list[SessionRecord] = []
    for row in rows:
        attendance_session, course, faculty = row[0], row[1], row[2]
        if _is_postgres(db):
            latitude, longitude = float(row[3]), float(row[4])
        else:
            latitude, longitude = _parse_wkt_center(attendance_session.center_snapshot)
        records.append(
            SessionRecord(attendance_session, course, faculty, latitude, longitude)
        )
    return records


def _query_records(
    db: Session,
    conditions: list,
    *,
    order_by: list,
    offset: int | None = None,
    limit: int | None = None,
) -> list[SessionRecord]:
    statement = _record_statement(db).where(*conditions).order_by(*order_by)
    if offset is not None:
        statement = statement.offset(offset)
    if limit is not None:
        statement = statement.limit(limit)
    return _transform_rows(db, db.execute(statement).all())


def _total(db: Session, conditions: list) -> int:  # type: ignore[type-arg]
    return (
        db.scalar(
            select(func.count())
            .select_from(AttendanceSession)
            .join(CourseClass, CourseClass.id == AttendanceSession.class_id)
            .where(*conditions)
        )
        or 0
    )


def get_session(db: Session, session_id: uuid.UUID) -> AttendanceSession:
    attendance_session = db.get(AttendanceSession, session_id)
    if attendance_session is None:
        raise AppError(404, "NOT_FOUND", "Session not found.")
    return attendance_session


def get_session_record(db: Session, session_id: uuid.UUID) -> SessionRecord:
    records = _query_records(
        db,
        [AttendanceSession.id == session_id],
        order_by=[AttendanceSession.id.asc()],
    )
    if not records:
        raise AppError(404, "NOT_FOUND", "Session not found.")
    return records[0]


def _ensure_no_overlap(
    db: Session, class_id: uuid.UUID, starts_at: datetime, ends_at: datetime
) -> None:
    overlapping = db.scalar(
        select(AttendanceSession.id).where(
            AttendanceSession.class_id == class_id,
            AttendanceSession.status != SessionStatus.CANCELLED,
            AttendanceSession.starts_at < ends_at,
            AttendanceSession.ends_at > starts_at,
        )
    )
    if overlapping is not None:
        raise AppError(
            409,
            "SESSION_OVERLAP",
            "Another session for this class overlaps the requested time window.",
        )


def create_session(
    db: Session,
    payload: SessionCreateRequest,
    *,
    actor: User,
    request: Request | None = None,
) -> SessionRecord:
    class_record = get_class_record(db, payload.class_id)
    course = class_record.course
    geofence = class_record.geofence

    if course.faculty_id != actor.id:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Only the faculty assigned to this class may create a session.",
        )
    if not course.is_active:
        raise AppError(409, "CLASS_INACTIVE", "Sessions cannot be created for an inactive class.")
    if not geofence.is_active:
        raise AppError(
            422, "GEOFENCE_INVALID", "The class geofence is inactive."
        )

    starts_at = as_aware_utc(payload.starts_at)
    ends_at = as_aware_utc(payload.ends_at)
    _ensure_no_overlap(db, course.id, starts_at, ends_at)

    _, latitude, longitude = get_geofence_with_coordinates(db, geofence.id)
    attendance_session = AttendanceSession(
        class_id=course.id,
        faculty_id=course.faculty_id,
        geofence_id=geofence.id,
        title=payload.title,
        center_snapshot=_center_value(db, latitude, longitude),
        radius_m_snapshot=geofence.radius_m,
        starts_at=starts_at,
        ends_at=ends_at,
        status=SessionStatus.SCHEDULED,
        created_by=actor.id,
    )
    db.add(attendance_session)
    db.flush()

    write_audit(
        db,
        actor_id=actor.id,
        action="SESSION_CREATED",
        entity_type="session",
        entity_id=attendance_session.id,
        details={
            "class_id": str(course.id),
            "starts_at": starts_at.isoformat(),
            "ends_at": ends_at.isoformat(),
            "radius_m": geofence.radius_m,
        },
        request=request,
    )
    return get_session_record(db, attendance_session.id)


def list_sessions(
    db: Session,
    *,
    actor: User,
    class_id: uuid.UUID | None,
    status: SessionStatus | None,
    from_date: date | None,
    to_date: date | None,
    offset: int,
    limit: int,
) -> tuple[list[SessionRecord], int]:
    role = enum_value(actor.role)
    if role == UserRole.STUDENT.value:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Students should use the active sessions endpoint.",
        )
    if from_date is not None and to_date is not None and to_date < from_date:
        raise AppError(
            422, "VALIDATION_ERROR", "to_date must not be before from_date."
        )

    conditions = []
    if role == UserRole.FACULTY.value:
        conditions.append(AttendanceSession.faculty_id == actor.id)
    if class_id is not None:
        conditions.append(AttendanceSession.class_id == class_id)
    if status is not None:
        conditions.append(AttendanceSession.status == status)
    if from_date is not None:
        conditions.append(
            AttendanceSession.starts_at >= datetime.combine(from_date, time.min, tzinfo=UTC)
        )
    if to_date is not None:
        conditions.append(
            AttendanceSession.starts_at
            < datetime.combine(to_date + timedelta(days=1), time.min, tzinfo=UTC)
        )

    total = _total(db, conditions)
    records = _query_records(
        db,
        conditions,
        order_by=[AttendanceSession.starts_at.desc(), AttendanceSession.created_at.desc()],
        offset=offset,
        limit=limit,
    )
    return records, total


def _has_active_enrollment(db: Session, class_id: uuid.UUID, student_id: uuid.UUID) -> bool:
    return (
        db.scalar(
            select(Enrollment.id).where(
                Enrollment.class_id == class_id,
                Enrollment.student_id == student_id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
        )
        is not None
    )


def list_active_sessions(
    db: Session,
    *,
    actor: User,
    offset: int,
    limit: int,
) -> tuple[list[ActiveSessionRecord], int]:
    now = utcnow()
    role = enum_value(actor.role)
    conditions = [
        AttendanceSession.status == SessionStatus.OPEN,
        AttendanceSession.starts_at <= now,
        AttendanceSession.ends_at >= now,
    ]

    if role == UserRole.FACULTY.value:
        conditions.append(AttendanceSession.faculty_id == actor.id)
    elif role == UserRole.STUDENT.value:
        conditions.append(CourseClass.is_active.is_(True))
        conditions.append(
            select(Enrollment.id)
            .where(
                Enrollment.class_id == AttendanceSession.class_id,
                Enrollment.student_id == actor.id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
            .exists()
        )
    else:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "This endpoint is available to students and faculty.",
        )

    total = _total(db, conditions)
    records = _query_records(
        db,
        conditions,
        order_by=[AttendanceSession.starts_at.asc(), AttendanceSession.ends_at.asc()],
        offset=offset,
        limit=limit,
    )

    attendance_by_session: dict[uuid.UUID, AttendanceStatus] = {}
    if role == UserRole.STUDENT.value and records:
        session_ids = [record.attendance_session.id for record in records]
        rows = db.execute(
            select(Attendance.session_id, Attendance.status).where(
                Attendance.session_id.in_(session_ids),
                Attendance.student_id == actor.id,
            )
        ).all()
        attendance_by_session = {session_id: status for session_id, status in rows}

    return (
        [
            ActiveSessionRecord(
                record=record,
                my_attendance_status=attendance_by_session.get(
                    record.attendance_session.id
                ),
                server_time=now,
            )
            for record in records
        ],
        total,
    )


def get_session_with_access(
    db: Session, session_id: uuid.UUID, *, actor: User
) -> SessionRecord:
    record = get_session_record(db, session_id)
    role = enum_value(actor.role)
    attendance_session = record.attendance_session

    if role == UserRole.ADMIN.value:
        return record
    if (
        role == UserRole.FACULTY.value
        and attendance_session.faculty_id == actor.id
    ):
        return record
    if (
        role == UserRole.STUDENT.value
        and record.course.is_active
        and _has_active_enrollment(db, record.course.id, actor.id)
    ):
        return record

    raise AppError(403, "AUTH_FORBIDDEN", "You do not have access to this session.")


def _require_assigned_faculty(record: SessionRecord, actor: User) -> None:
    if (
        enum_value(actor.role) != UserRole.FACULTY.value
        or record.attendance_session.faculty_id != actor.id
    ):
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Only the assigned faculty member may change this session.",
        )


def _invalid_state(record: SessionRecord, expected: str) -> AppError:
    return AppError(
        409,
        "SESSION_INVALID_STATE",
        f"Only a {expected} session can perform this action; this session is "
        f"{enum_value(record.attendance_session.status)}.",
    )


def open_session(
    db: Session,
    record: SessionRecord,
    *,
    actor: User,
    request: Request | None = None,
) -> SessionRecord:
    _require_assigned_faculty(record, actor)
    attendance_session = record.attendance_session
    if enum_value(attendance_session.status) != SessionStatus.SCHEDULED.value:
        raise _invalid_state(record, "SCHEDULED")

    now = utcnow()
    if now > as_aware_utc(attendance_session.ends_at):
        raise AppError(
            409,
            "SESSION_WINDOW_CLOSED",
            "This session can no longer be opened because its end time has passed.",
        )

    another_open = db.scalar(
        select(AttendanceSession.id).where(
            AttendanceSession.class_id == attendance_session.class_id,
            AttendanceSession.id != attendance_session.id,
            AttendanceSession.status == SessionStatus.OPEN,
        )
    )
    if another_open is not None:
        raise AppError(
            409,
            "SESSION_ALREADY_OPEN",
            "Another session for this class is already open.",
        )

    attendance_session.status = SessionStatus.OPEN
    attendance_session.opened_at = now
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            409,
            "SESSION_ALREADY_OPEN",
            "Another session for this class is already open.",
        ) from exc

    write_audit(
        db,
        actor_id=actor.id,
        action="SESSION_OPENED",
        entity_type="session",
        entity_id=attendance_session.id,
        details={"opened_at": now.isoformat()},
        request=request,
    )
    return get_session_record(db, attendance_session.id)


def close_session(
    db: Session,
    record: SessionRecord,
    *,
    actor: User,
    request: Request | None = None,
) -> SessionRecord:
    _require_assigned_faculty(record, actor)
    attendance_session = record.attendance_session
    if enum_value(attendance_session.status) != SessionStatus.OPEN.value:
        raise _invalid_state(record, "OPEN")

    now = utcnow()
    attendance_session.status = SessionStatus.CLOSED
    attendance_session.closed_at = now
    db.flush()
    write_audit(
        db,
        actor_id=actor.id,
        action="SESSION_CLOSED",
        entity_type="session",
        entity_id=attendance_session.id,
        details={"closed_at": now.isoformat()},
        request=request,
    )
    return get_session_record(db, attendance_session.id)


def cancel_session(
    db: Session,
    record: SessionRecord,
    *,
    actor: User,
    request: Request | None = None,
) -> SessionRecord:
    _require_assigned_faculty(record, actor)
    attendance_session = record.attendance_session
    current_status = enum_value(attendance_session.status)
    if current_status not in (SessionStatus.SCHEDULED.value, SessionStatus.OPEN.value):
        raise _invalid_state(record, "SCHEDULED or OPEN")

    if current_status == SessionStatus.OPEN.value:
        attendance_count = (
            db.scalar(
                select(func.count())
                .select_from(Attendance)
                .where(Attendance.session_id == attendance_session.id)
            )
            or 0
        )
        if attendance_count > 0:
            raise AppError(
                409,
                "SESSION_HAS_ATTENDANCE",
                "An open session with attendance must be closed instead of cancelled.",
            )

    now = utcnow()
    attendance_session.status = SessionStatus.CANCELLED
    attendance_session.cancelled_at = now
    db.flush()
    write_audit(
        db,
        actor_id=actor.id,
        action="SESSION_CANCELLED",
        entity_type="session",
        entity_id=attendance_session.id,
        details={
            "previous_status": current_status,
            "cancelled_at": now.isoformat(),
        },
        request=request,
    )
    return get_session_record(db, attendance_session.id)
