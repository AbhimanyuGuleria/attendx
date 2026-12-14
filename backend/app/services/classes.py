from __future__ import annotations

import uuid
from dataclasses import dataclass

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.academic import CourseClass, Enrollment, Geofence
from app.models.attendance import Attendance
from app.models.auth import User
from app.models.enums import (
    AttendanceStatus,
    EnrollmentStatus,
    SessionStatus,
    UserRole,
)
from app.models.session import Session as AttendanceSession
from app.schemas.classes import (
    BulkEnrollmentRequest,
    BulkEnrollmentResponse,
    ClassCreateRequest,
    ClassUpdateRequest,
    EnrolledStudentItem,
    EnrollmentError,
)
from app.services.audit import write_audit
from app.services.tokens import utcnow


@dataclass(frozen=True)
class ClassRecord:
    course: CourseClass
    faculty: User
    geofence: Geofence


def enum_value(value: object) -> str:
    return value.value if hasattr(value, "value") else str(value)


def _record_statement():  # type: ignore[no-untyped-def]
    return (
        select(CourseClass, User, Geofence)
        .join(User, User.id == CourseClass.faculty_id)
        .join(Geofence, Geofence.id == CourseClass.geofence_id)
    )


def get_class(db: Session, class_id: uuid.UUID) -> CourseClass:
    course = db.get(CourseClass, class_id)
    if course is None:
        raise AppError(404, "NOT_FOUND", "Class not found.")
    return course


def get_class_record(db: Session, class_id: uuid.UUID) -> ClassRecord:
    row = db.execute(
        _record_statement().where(CourseClass.id == class_id)
    ).one_or_none()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Class not found.")
    return ClassRecord(*row)


def _require_active_faculty(db: Session, faculty_id: uuid.UUID) -> User:
    faculty = db.get(User, faculty_id)
    if (
        faculty is None
        or enum_value(faculty.role) != UserRole.FACULTY.value
        or not faculty.is_active
    ):
        raise AppError(
            422,
            "FACULTY_INVALID",
            "The assigned faculty member is not an active faculty user.",
        )
    return faculty


def _require_active_geofence(db: Session, geofence_id: uuid.UUID) -> Geofence:
    geofence = db.get(Geofence, geofence_id)
    if geofence is None or not geofence.is_active:
        raise AppError(
            422,
            "GEOFENCE_INVALID",
            "The selected geofence does not exist or is inactive.",
        )
    return geofence


def _ensure_code_available(
    db: Session, code: str, *, exclude_class_id: uuid.UUID | None = None
) -> None:
    conditions = [CourseClass.code == code]
    if exclude_class_id is not None:
        conditions.append(CourseClass.id != exclude_class_id)
    if db.scalar(select(CourseClass.id).where(*conditions)) is not None:
        raise AppError(409, "CLASS_CODE_EXISTS", "A class with this code already exists.")


def create_class(
    db: Session,
    payload: ClassCreateRequest,
    *,
    actor: User,
    request: Request | None = None,
) -> ClassRecord:
    _require_active_faculty(db, payload.faculty_id)
    _require_active_geofence(db, payload.geofence_id)
    _ensure_code_available(db, payload.code)

    course = CourseClass(
        code=payload.code,
        name=payload.name,
        subject=payload.subject,
        department=payload.department,
        semester=payload.semester,
        faculty_id=payload.faculty_id,
        geofence_id=payload.geofence_id,
        is_active=True,
    )
    db.add(course)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            409, "CLASS_CODE_EXISTS", "A class with this code already exists."
        ) from exc

    write_audit(
        db,
        actor_id=actor.id,
        action="CLASS_CREATED",
        entity_type="class",
        entity_id=course.id,
        details={
            "code": course.code,
            "faculty_id": str(course.faculty_id),
            "geofence_id": str(course.geofence_id),
        },
        request=request,
    )
    return get_class_record(db, course.id)


def list_classes(
    db: Session,
    *,
    actor: User,
    include_inactive: bool,
    offset: int,
    limit: int,
) -> tuple[list[ClassRecord], int]:
    role = enum_value(actor.role)
    if role == UserRole.STUDENT.value and include_inactive:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Only faculty and administrators may list inactive classes.",
        )

    conditions = []
    if role == UserRole.FACULTY.value:
        conditions.append(CourseClass.faculty_id == actor.id)
    elif role == UserRole.STUDENT.value:
        conditions.append(
            select(Enrollment.id)
            .where(
                Enrollment.class_id == CourseClass.id,
                Enrollment.student_id == actor.id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
            .exists()
        )

    if not include_inactive:
        conditions.append(CourseClass.is_active.is_(True))

    total = (
        db.scalar(select(func.count()).select_from(CourseClass).where(*conditions)) or 0
    )
    rows = db.execute(
        _record_statement()
        .where(*conditions)
        .order_by(CourseClass.code.asc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [ClassRecord(*row) for row in rows], total


def get_class_with_access(
    db: Session, class_id: uuid.UUID, *, actor: User
) -> ClassRecord:
    record = get_class_record(db, class_id)
    role = enum_value(actor.role)

    if role == UserRole.ADMIN.value:
        return record
    if role == UserRole.FACULTY.value and record.course.faculty_id == actor.id:
        return record
    if role == UserRole.STUDENT.value and record.course.is_active:
        enrolled = db.scalar(
            select(Enrollment.id).where(
                Enrollment.class_id == record.course.id,
                Enrollment.student_id == actor.id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
        )
        if enrolled is not None:
            return record

    raise AppError(403, "AUTH_FORBIDDEN", "You do not have access to this class.")


def update_class(
    db: Session,
    record: ClassRecord,
    payload: ClassUpdateRequest,
    *,
    actor: User,
    request: Request | None = None,
) -> ClassRecord:
    changes = payload.model_dump(exclude_unset=True)
    course = record.course
    if not changes:
        return record

    if "code" in changes:
        _ensure_code_available(db, changes["code"], exclude_class_id=course.id)
    if "faculty_id" in changes:
        _require_active_faculty(db, changes["faculty_id"])
    if "geofence_id" in changes:
        _require_active_geofence(db, changes["geofence_id"])

    deactivating = changes.get("is_active") is False and course.is_active
    if deactivating:
        open_session = db.scalar(
            select(AttendanceSession.id).where(
                AttendanceSession.class_id == course.id,
                AttendanceSession.status == SessionStatus.OPEN,
            )
        )
        if open_session is not None:
            raise AppError(
                409,
                "CLASS_HAS_OPEN_SESSION",
                "Close or cancel the open session before deactivating the class.",
            )

    for field, value in changes.items():
        setattr(course, field, value)

    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            409, "CLASS_CODE_EXISTS", "A class with this code already exists."
        ) from exc

    action = "CLASS_DEACTIVATED" if deactivating else "CLASS_UPDATED"
    write_audit(
        db,
        actor_id=actor.id,
        action=action,
        entity_type="class",
        entity_id=course.id,
        details={
            "fields": sorted(changes),
            "code": course.code,
            "is_active": course.is_active,
        },
        request=request,
    )
    return get_class_record(db, course.id)


def enroll_students(
    db: Session,
    course: CourseClass,
    payload: BulkEnrollmentRequest,
    *,
    actor: User,
    request: Request | None = None,
) -> BulkEnrollmentResponse:
    if not course.is_active:
        raise AppError(409, "CLASS_INACTIVE", "Students cannot be enrolled in an inactive class.")

    requested_ids = list(dict.fromkeys(payload.student_ids))
    users = db.scalars(select(User).where(User.id.in_(requested_ids))).all()
    users_by_id = {user.id: user for user in users}

    enrollments = db.scalars(
        select(Enrollment).where(
            Enrollment.class_id == course.id,
            Enrollment.student_id.in_(requested_ids),
        )
    ).all()
    enrollments_by_student = {row.student_id: row for row in enrollments}

    added: list[uuid.UUID] = []
    reactivated: list[uuid.UUID] = []
    skipped: list[uuid.UUID] = []
    errors: list[EnrollmentError] = []

    for student_id in requested_ids:
        user = users_by_id.get(student_id)
        if user is None:
            errors.append(
                EnrollmentError(
                    student_id=student_id,
                    code="STUDENT_NOT_FOUND",
                    message="Student account not found.",
                )
            )
            continue
        if enum_value(user.role) != UserRole.STUDENT.value:
            errors.append(
                EnrollmentError(
                    student_id=student_id,
                    code="NOT_A_STUDENT",
                    message="User is not a student.",
                )
            )
            continue
        if not user.is_active:
            errors.append(
                EnrollmentError(
                    student_id=student_id,
                    code="STUDENT_INACTIVE",
                    message="Student account is inactive.",
                )
            )
            continue

        enrollment = enrollments_by_student.get(student_id)
        if enrollment is None:
            db.add(
                Enrollment(
                    class_id=course.id,
                    student_id=student_id,
                    status=EnrollmentStatus.ACTIVE,
                )
            )
            added.append(student_id)
        elif enum_value(enrollment.status) == EnrollmentStatus.ACTIVE.value:
            skipped.append(student_id)
        else:
            enrollment.status = EnrollmentStatus.ACTIVE
            enrollment.dropped_at = None
            reactivated.append(student_id)

    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            409,
            "ENROLLMENT_CONFLICT",
            "An enrolment changed concurrently. Reload the class and try again.",
        ) from exc

    if added or reactivated:
        write_audit(
            db,
            actor_id=actor.id,
            action="ENROLLMENTS_UPDATED",
            entity_type="class",
            entity_id=course.id,
            details={
                "added": [str(student_id) for student_id in added],
                "reactivated": [str(student_id) for student_id in reactivated],
                "skipped": len(skipped),
                "errors": len(errors),
            },
            request=request,
        )

    return BulkEnrollmentResponse(
        added=added,
        reactivated=reactivated,
        skipped=skipped,
        errors=errors,
    )


def drop_enrollment(
    db: Session,
    course: CourseClass,
    student_id: uuid.UUID,
    *,
    actor: User,
    request: Request | None = None,
) -> tuple[Enrollment, bool]:
    enrollment = db.scalar(
        select(Enrollment).where(
            Enrollment.class_id == course.id,
            Enrollment.student_id == student_id,
        )
    )
    if enrollment is None:
        raise AppError(404, "ENROLLMENT_NOT_FOUND", "Enrolment not found.")

    if enum_value(enrollment.status) == EnrollmentStatus.DROPPED.value:
        return enrollment, False

    enrollment.status = EnrollmentStatus.DROPPED
    enrollment.dropped_at = utcnow()
    db.flush()
    write_audit(
        db,
        actor_id=actor.id,
        action="ENROLLMENT_DROPPED",
        entity_type="class",
        entity_id=course.id,
        details={"student_id": str(student_id)},
        request=request,
    )
    return enrollment, True


def _require_roster_access(record: ClassRecord, actor: User) -> None:
    role = enum_value(actor.role)
    if role == UserRole.ADMIN.value:
        return
    if role == UserRole.FACULTY.value and record.course.faculty_id == actor.id:
        return
    raise AppError(403, "AUTH_FORBIDDEN", "You do not have access to this class roster.")


def list_class_students(
    db: Session,
    record: ClassRecord,
    *,
    status: EnrollmentStatus,
    session_id: uuid.UUID | None,
    actor: User,
    offset: int,
    limit: int,
) -> tuple[list[EnrolledStudentItem], int]:
    _require_roster_access(record, actor)

    attendance_by_student: dict[uuid.UUID, AttendanceStatus] = {}
    if session_id is not None:
        attendance_session = db.get(AttendanceSession, session_id)
        if attendance_session is None or attendance_session.class_id != record.course.id:
            raise AppError(
                422,
                "SESSION_NOT_IN_CLASS",
                "The session does not belong to this class.",
            )

    conditions = [
        Enrollment.class_id == record.course.id,
        Enrollment.status == status,
    ]
    total = (
        db.scalar(select(func.count()).select_from(Enrollment).where(*conditions)) or 0
    )
    rows = db.execute(
        select(Enrollment, User)
        .join(User, User.id == Enrollment.student_id)
        .where(*conditions)
        .order_by(User.roll_number.asc(), User.full_name.asc())
        .offset(offset)
        .limit(limit)
    ).all()

    if session_id is not None and rows:
        student_ids = [enrollment.student_id for enrollment, _ in rows]
        attendance_rows = db.execute(
            select(Attendance.student_id, Attendance.status).where(
                Attendance.session_id == session_id,
                Attendance.student_id.in_(student_ids),
            )
        ).all()
        attendance_by_student = {
            student_id: attendance_status
            for student_id, attendance_status in attendance_rows
        }

    items = [
        EnrolledStudentItem(
            student_id=enrollment.student_id,
            full_name=student.full_name,
            roll_number=student.roll_number,
            enrollment_status=enrollment.status,
            enrolled_at=enrollment.enrolled_at,
            dropped_at=enrollment.dropped_at,
            attendance_status=attendance_by_student.get(enrollment.student_id),
        )
        for enrollment, student in rows
    ]
    return items, total
