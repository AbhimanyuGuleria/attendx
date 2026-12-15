from __future__ import annotations

import csv
import io
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from fastapi.responses import Response
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.academic import CourseClass, Enrollment
from app.models.attendance import Attendance, AttendanceAttempt
from app.models.auth import Device, User
from app.models.enums import (
    AttemptDecision,
    AttendanceStatus,
    EnrollmentStatus,
    SessionStatus,
    UserRole,
)
from app.models.session import Session as AttendanceSession
from app.schemas.attendance import AttemptStudent
from app.schemas.reports import (
    AdminAttemptCounts,
    AdminAttendanceCounts,
    AdminClassCounts,
    AdminDeviceCounts,
    AdminOverviewResponse,
    AdminSessionCounts,
    AdminUserCounts,
    ClassReportResponse,
    ClassReportStudent,
    ReportClassBrief,
    StudentReportResponse,
    StudentReportStudent,
    StudentSummaryResponse,
    StudentSummarySubject,
    SummaryCounts,
    SuspiciousAttemptItem,
)
from app.services.attendance import (
    get_session_attendance,
    get_session_for_faculty_admin,
    list_attendance_history,
)
from app.services.classes import enum_value, get_class_record
from app.services.tokens import utcnow

PRESENT_STATUSES = {
    AttendanceStatus.GPS_VERIFIED.value,
    AttendanceStatus.MANUAL_VERIFIED.value,
}
_MOCK_REASONS = {
    "MOCK_LOCATION_DETECTED",
    "MOCK_APP_OP_ENABLED",
}


def _role(actor: User) -> str:
    return enum_value(actor.role)


def _validate_dates(from_date: date | None, to_date: date | None) -> None:
    if from_date is not None and to_date is not None and to_date < from_date:
        raise AppError(
            422, "VALIDATION_ERROR", "to_date must not be before from_date."
        )


def _date_conditions(
    column: Any, from_date: date | None, to_date: date | None
) -> list[Any]:
    conditions = []
    if from_date is not None:
        conditions.append(
            column >= datetime.combine(from_date, time.min, tzinfo=UTC)
        )
    if to_date is not None:
        conditions.append(
            column
            < datetime.combine(to_date + timedelta(days=1), time.min, tzinfo=UTC)
        )
    return conditions


def _completed_session_conditions(now: datetime | None = None) -> list[Any]:
    current = now or utcnow()
    return [
        or_(
            AttendanceSession.status == SessionStatus.CLOSED,
            and_(
                AttendanceSession.status == SessionStatus.OPEN,
                AttendanceSession.ends_at <= current,
            ),
        )
    ]


def _percentage(present: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((present / total) * 100, 2)


def _count(db: Session, model: Any, conditions: list[Any] | None = None) -> int:
    statement = select(func.count()).select_from(model)
    if conditions:
        statement = statement.where(*conditions)
    return db.scalar(statement) or 0


def _student_summary(
    db: Session,
    student_id: uuid.UUID,
    *,
    from_date: date | None,
    to_date: date | None,
) -> StudentSummaryResponse:
    _validate_dates(from_date, to_date)
    now = utcnow()
    conditions = [
        Enrollment.student_id == student_id,
        Enrollment.status == EnrollmentStatus.ACTIVE,
        *_completed_session_conditions(now),
        *_date_conditions(AttendanceSession.starts_at, from_date, to_date),
    ]
    rows = db.execute(
        select(AttendanceSession, CourseClass)
        .join(Enrollment, Enrollment.class_id == AttendanceSession.class_id)
        .join(CourseClass, CourseClass.id == AttendanceSession.class_id)
        .where(*conditions)
        .order_by(CourseClass.code.asc(), AttendanceSession.starts_at.asc())
    ).all()

    session_ids = [session.id for session, _course in rows]
    present_session_ids: set[uuid.UUID] = set()
    if session_ids:
        present_rows = db.execute(
            select(Attendance.session_id).where(
                Attendance.student_id == student_id,
                Attendance.session_id.in_(session_ids),
                Attendance.status.in_(
                    [AttendanceStatus.GPS_VERIFIED, AttendanceStatus.MANUAL_VERIFIED]
                ),
            )
        ).scalars().all()
        present_session_ids = set(present_rows)

    subjects_by_class: dict[uuid.UUID, StudentSummarySubject] = {}
    for session, course in rows:
        subject = subjects_by_class.get(course.id)
        if subject is None:
            subject = StudentSummarySubject(
                class_id=course.id,
                class_code=course.code,
                subject=course.subject,
                total_sessions=0,
                present=0,
                absent=0,
                percentage=0.0,
            )
            subjects_by_class[course.id] = subject
        subject.total_sessions += 1
        if session.id in present_session_ids:
            subject.present += 1

    subjects: list[StudentSummarySubject] = []
    total_present = 0
    for subject in subjects_by_class.values():
        subject.absent = subject.total_sessions - subject.present
        subject.percentage = _percentage(subject.present, subject.total_sessions)
        total_present += subject.present
        subjects.append(subject)

    total_sessions = len(rows)
    return StudentSummaryResponse(
        overall=SummaryCounts(
            total_sessions=total_sessions,
            present=total_present,
            absent=total_sessions - total_present,
            percentage=_percentage(total_present, total_sessions),
        ),
        subjects=subjects,
    )


def get_student_summary(
    db: Session,
    *,
    actor: User,
    from_date: date | None = None,
    to_date: date | None = None,
) -> StudentSummaryResponse:
    if _role(actor) != UserRole.STUDENT.value:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Only a student can view their own attendance summary.",
        )
    return _student_summary(
        db, actor.id, from_date=from_date, to_date=to_date
    )


def _get_student(db: Session, student_id: uuid.UUID) -> User:
    student = db.get(User, student_id)
    if (
        student is None
        or enum_value(student.role) != UserRole.STUDENT.value
    ):
        raise AppError(404, "NOT_FOUND", "Student not found.")
    return student


def _ensure_student_report_access(
    db: Session, student: User, *, actor: User
) -> None:
    role = _role(actor)
    if role == UserRole.ADMIN.value or actor.id == student.id:
        return
    if role == UserRole.FACULTY.value:
        taught = db.scalar(
            select(Enrollment.id)
            .join(
                CourseClass,
                CourseClass.id == Enrollment.class_id,
            )
            .where(
                Enrollment.student_id == student.id,
                CourseClass.faculty_id == actor.id,
            )
        )
        if taught is not None:
            return
    raise AppError(
        403, "AUTH_FORBIDDEN", "You do not have access to this student's report."
    )


def get_student_report(
    db: Session,
    student_id: uuid.UUID,
    *,
    actor: User,
    from_date: date | None = None,
    to_date: date | None = None,
) -> StudentReportResponse:
    _validate_dates(from_date, to_date)
    student = _get_student(db, student_id)
    _ensure_student_report_access(db, student, actor=actor)
    summary = _student_summary(
        db, student.id, from_date=from_date, to_date=to_date
    )
    return StudentReportResponse(
        student=StudentReportStudent(
            id=student.id,
            roll_number=student.roll_number,
            full_name=student.full_name,
        ),
        from_date=from_date,
        to_date=to_date,
        overall=summary.overall,
        subjects=summary.subjects,
    )


def get_class_report(
    db: Session,
    class_id: uuid.UUID,
    *,
    actor: User,
    from_date: date | None = None,
    to_date: date | None = None,
) -> ClassReportResponse:
    _validate_dates(from_date, to_date)
    record = get_class_record(db, class_id)
    role = _role(actor)
    if role == UserRole.FACULTY.value:
        if record.course.faculty_id != actor.id:
            raise AppError(
                403,
                "AUTH_FORBIDDEN",
                "Only the assigned faculty member can view this class report.",
            )
    elif role != UserRole.ADMIN.value:
        raise AppError(
            403, "AUTH_FORBIDDEN", "You do not have access to this class report."
        )

    now = utcnow()
    session_conditions = [
        AttendanceSession.class_id == class_id,
        *_completed_session_conditions(now),
        *_date_conditions(AttendanceSession.starts_at, from_date, to_date),
    ]
    session_ids = db.execute(
        select(AttendanceSession.id).where(*session_conditions)
    ).scalars().all()
    total_sessions = len(session_ids)

    enrolments = db.execute(
        select(Enrollment, User)
        .join(User, User.id == Enrollment.student_id)
        .where(Enrollment.class_id == class_id)
        .order_by(User.roll_number.asc(), User.full_name.asc())
    ).all()

    counts: dict[uuid.UUID, dict[str, int]] = defaultdict(
        lambda: {"present": 0, "flagged": 0, "rejected": 0}
    )
    if session_ids:
        attendance_rows = db.execute(
            select(Attendance.student_id, Attendance.status).where(
                Attendance.session_id.in_(session_ids)
            )
        ).all()
        for student_id, status in attendance_rows:
            status_value = enum_value(status)
            if status_value in PRESENT_STATUSES:
                counts[student_id]["present"] += 1
            elif status_value == AttendanceStatus.FLAGGED_FOR_REVIEW.value:
                counts[student_id]["flagged"] += 1
            elif status_value == AttendanceStatus.REJECTED.value:
                counts[student_id]["rejected"] += 1

    students: list[ClassReportStudent] = []
    for _enrollment, student in enrolments:
        student_counts = counts[student.id]
        present = student_counts["present"]
        students.append(
            ClassReportStudent(
                student_id=student.id,
                roll_number=student.roll_number,
                full_name=student.full_name,
                total_sessions=total_sessions,
                present=present,
                absent=max(total_sessions - present, 0),
                flagged=student_counts["flagged"],
                rejected=student_counts["rejected"],
                percentage=_percentage(present, total_sessions),
            )
        )

    return ClassReportResponse(
        class_=ReportClassBrief(
            id=record.course.id,
            code=record.course.code,
            name=record.course.name,
            subject=record.course.subject,
        ),
        from_date=from_date,
        to_date=to_date,
        total_sessions=total_sessions,
        students=students,
    )


def _csv_value(value: Any) -> Any:
    if isinstance(value, str):
        stripped = value.lstrip()
        if stripped.startswith(("=", "+", "-", "@")):
            return f"'{value}"
    return value


def build_csv(headers: list[str], rows: list[list[Any]]) -> str:
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\r\n")
    writer.writerow(headers)
    for row in rows:
        writer.writerow([_csv_value(value) for value in row])
    return output.getvalue()


def csv_response(filename: str, headers: list[str], rows: list[list[Any]]) -> Response:
    content = build_csv(headers, rows)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


def class_report_csv(report: ClassReportResponse, filename: str) -> Response:
    rows = [
        [
            student.student_id,
            student.roll_number,
            student.full_name,
            student.total_sessions,
            student.present,
            student.absent,
            student.flagged,
            student.rejected,
            student.percentage,
        ]
        for student in report.students
    ]
    return csv_response(
        filename,
        [
            "student_id",
            "roll_number",
            "full_name",
            "total_sessions",
            "present",
            "absent",
            "flagged",
            "rejected",
            "percentage",
        ],
        rows,
    )


def session_attendance_csv(
    db: Session, session_id: uuid.UUID, *, actor: User
) -> Response:
    record = get_session_for_faculty_admin(db, session_id, actor=actor)
    attendance = get_session_attendance(db, record)
    rows = [
        [
            student.student_id,
            student.roll_number,
            student.full_name,
            student.attendance_id,
            student.attendance_status.value
            if hasattr(student.attendance_status, "value")
            else student.attendance_status,
            student.method.value
            if hasattr(student.method, "value")
            else student.method,
            student.recorded_at.isoformat() if student.recorded_at else None,
        ]
        for student in attendance.students
    ]
    filename = (
        f"attendx-session-{record.course.code}-{session_id}.csv".replace("/", "-")
    )
    return csv_response(
        filename,
        [
            "student_id",
            "roll_number",
            "full_name",
            "attendance_id",
            "attendance_status",
            "method",
            "recorded_at",
        ],
        rows,
    )


def attendance_history_csv(
    db: Session,
    *,
    actor: User,
    class_id: uuid.UUID | None,
    session_id: uuid.UUID | None,
    student_id: uuid.UUID | None,
    status: AttendanceStatus | None,
    from_date: date | None,
    to_date: date | None,
) -> Response:
    items = []
    page = 1
    while True:
        batch, total = list_attendance_history(
            db,
            actor=actor,
            class_id=class_id,
            session_id=session_id,
            student_id=student_id,
            status=status,
            from_date=from_date,
            to_date=to_date,
            offset=(page - 1) * 100,
            limit=100,
        )
        items.extend(batch)
        if len(items) >= total or not batch:
            break
        page += 1

    rows = [
        [
            item.attendance_id,
            item.session_id,
            item.class_.id,
            item.class_.code,
            item.class_.name,
            item.student.id,
            item.student.roll_number,
            item.student.full_name,
            item.status.value,
            item.method.value,
            item.recorded_at.isoformat(),
        ]
        for item in items
    ]
    return csv_response(
        "attendx-attendance-history.csv",
        [
            "attendance_id",
            "session_id",
            "class_id",
            "class_code",
            "class_name",
            "student_id",
            "roll_number",
            "student_name",
            "status",
            "method",
            "recorded_at",
        ],
        rows,
    )


def _is_suspicious(attempt: AttendanceAttempt) -> bool:
    if enum_value(attempt.decision) != AttemptDecision.ACCEPTED.value:
        return True
    if attempt.risk_score is not None and attempt.risk_score >= 50:
        return True
    reasons = set(attempt.reasons or [])
    if reasons & _MOCK_REASONS:
        return True
    signals = attempt.signals or {}
    return bool(
        signals.get("mock_location") is True
        or signals.get("mock_app_op_enabled") is True
    )


def _attempt_item(
    attempt: AttendanceAttempt, student: User
) -> SuspiciousAttemptItem:
    return SuspiciousAttemptItem(
        attempt_id=attempt.id,
        session_id=attempt.session_id,
        student=AttemptStudent(
            id=student.id,
            roll_number=student.roll_number,
            full_name=student.full_name,
        ),
        device_id=attempt.device_id,
        decision=attempt.decision,
        reasons=list(attempt.reasons or []),
        risk_score=attempt.risk_score,
        distance_m=attempt.distance_m,
        accuracy_m=attempt.accuracy_m,
        latitude=attempt.latitude,
        longitude=attempt.longitude,
        location_timestamp=attempt.location_timestamp,
        submitted_at=attempt.submitted_at,
        signals=dict(attempt.signals or {}),
    )


def list_suspicious_attempts(
    db: Session,
    *,
    decision: AttemptDecision | None,
    mock: bool | None,
    min_risk_score: int | None,
    from_date: date | None,
    to_date: date | None,
    offset: int,
    limit: int,
) -> tuple[list[SuspiciousAttemptItem], int]:
    _validate_dates(from_date, to_date)
    conditions: list[Any] = []
    if decision is not None:
        conditions.append(AttendanceAttempt.decision == decision)
    if min_risk_score is not None:
        conditions.append(AttendanceAttempt.risk_score >= min_risk_score)
    conditions.extend(
        _date_conditions(AttendanceAttempt.submitted_at, from_date, to_date)
    )

    rows = db.execute(
        select(AttendanceAttempt, User)
        .join(User, User.id == AttendanceAttempt.student_id)
        .where(*conditions)
        .order_by(
            AttendanceAttempt.submitted_at.desc(), AttendanceAttempt.id.desc()
        )
    ).all()

    suspicious: list[SuspiciousAttemptItem] = []
    for attempt, student in rows:
        is_mock = bool(
            (attempt.signals or {}).get("mock_location") is True
            or (attempt.signals or {}).get("mock_app_op_enabled") is True
            or set(attempt.reasons or []) & _MOCK_REASONS
        )
        if mock is not None and is_mock != mock:
            continue
        if _is_suspicious(attempt):
            suspicious.append(_attempt_item(attempt, student))

    total = len(suspicious)
    return suspicious[offset : offset + limit], total


def get_admin_overview(db: Session) -> AdminOverviewResponse:
    now = utcnow()

    def status_count(model: Any, column: Any, value: Any) -> int:
        return _count(db, model, [column == value])

    users_total = _count(db, User)
    users_active = _count(db, User, [User.is_active.is_(True)])
    classes_total = _count(db, CourseClass)
    classes_active = _count(db, CourseClass, [CourseClass.is_active.is_(True)])
    devices_total = _count(db, Device)
    devices_active = _count(db, Device, [Device.is_active.is_(True)])
    attempts_total = _count(db, AttendanceAttempt)
    suspicious_attempts = db.execute(select(AttendanceAttempt)).scalars().all()
    suspicious_count = sum(1 for attempt in suspicious_attempts if _is_suspicious(attempt))

    return AdminOverviewResponse(
        users=AdminUserCounts(
            total=users_total,
            active=users_active,
            inactive=users_total - users_active,
            students=status_count(User, User.role, UserRole.STUDENT),
            faculty=status_count(User, User.role, UserRole.FACULTY),
            admins=status_count(User, User.role, UserRole.ADMIN),
        ),
        classes=AdminClassCounts(
            total=classes_total,
            active=classes_active,
            inactive=classes_total - classes_active,
        ),
        devices=AdminDeviceCounts(
            total=devices_total,
            active=devices_active,
            revoked=devices_total - devices_active,
        ),
        sessions=AdminSessionCounts(
            total=_count(db, AttendanceSession),
            active_now=_count(
                db,
                AttendanceSession,
                [
                    AttendanceSession.status == SessionStatus.OPEN,
                    AttendanceSession.starts_at <= now,
                    AttendanceSession.ends_at >= now,
                ],
            ),
            scheduled=status_count(
                AttendanceSession, AttendanceSession.status, SessionStatus.SCHEDULED
            ),
            open=status_count(
                AttendanceSession, AttendanceSession.status, SessionStatus.OPEN
            ),
            closed=status_count(
                AttendanceSession, AttendanceSession.status, SessionStatus.CLOSED
            ),
            cancelled=status_count(
                AttendanceSession,
                AttendanceSession.status,
                SessionStatus.CANCELLED,
            ),
        ),
        attendance=AdminAttendanceCounts(
            total=_count(db, Attendance),
            gps_verified=status_count(
                Attendance, Attendance.status, AttendanceStatus.GPS_VERIFIED
            ),
            manual_verified=status_count(
                Attendance, Attendance.status, AttendanceStatus.MANUAL_VERIFIED
            ),
            flagged=status_count(
                Attendance,
                Attendance.status,
                AttendanceStatus.FLAGGED_FOR_REVIEW,
            ),
            rejected=status_count(
                Attendance, Attendance.status, AttendanceStatus.REJECTED
            ),
        ),
        attempts=AdminAttemptCounts(
            total=attempts_total,
            accepted=status_count(
                AttendanceAttempt, AttendanceAttempt.decision, AttemptDecision.ACCEPTED
            ),
            flagged=status_count(
                AttendanceAttempt, AttendanceAttempt.decision, AttemptDecision.FLAGGED
            ),
            rejected=status_count(
                AttendanceAttempt,
                AttendanceAttempt.decision,
                AttemptDecision.REJECTED,
            ),
            suspicious=suspicious_count,
        ),
    )
