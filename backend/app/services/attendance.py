from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import (
    AccessTokenClaims,
    canonical_payload_hash,
    hash_installation_id,
)
from app.models.academic import CourseClass, Enrollment
from app.models.attendance import Attendance, AttendanceAttempt
from app.models.auth import Device, User
from app.models.enums import (
    AttemptDecision,
    AttendanceMethod,
    AttendanceStatus,
    EnrollmentStatus,
    SessionStatus,
    UserRole,
)
from app.models.session import Session as AttendanceSession
from app.schemas.attendance import (
    AttemptStudent,
    AttendanceHistoryClass,
    AttendanceHistoryItem,
    AttendanceHistoryStudent,
    AttendanceReviewRequest,
    AttendanceReviewResponse,
    CheckInRequest,
    CheckInResponse,
    ManualAttendanceRequest,
    ManualAttendanceResponse,
    ReviewDecision,
    SessionAttemptItem,
    SessionAttendanceCounts,
    SessionAttendanceResponse,
    SessionAttendanceSession,
    SessionAttendanceStudent,
)
from app.services.audit import request_ip, request_user_agent, write_audit
from app.services.classes import enum_value
from app.services.geo import haversine_m, point_value, session_center_distance_m
from app.services.sessions import SessionRecord, get_session_record
from app.services.tokens import as_aware_utc, utcnow

logger = logging.getLogger("attendx.attendance")

RISK_WEIGHTS: dict[str, int] = {
    "OUTSIDE_GEOFENCE": 50,
    "MOCK_LOCATION_DETECTED": 50,
    "STALE_LOCATION": 40,
    "FUTURE_LOCATION": 40,
    "IMPOSSIBLE_MOVEMENT": 30,
    "BOUNDARY_UNCERTAINTY": 25,
    "MOCK_APP_OP_ENABLED": 25,
    "POOR_GPS_ACCURACY": 20,
    "DEVELOPER_OPTIONS_ENABLED": 10,
    "SESSION_WINDOW_CLOSED": 10,
    "DUPLICATE_ATTENDANCE": 0,
}

_REJECTION_MESSAGES = {
    "SESSION_WINDOW_CLOSED": "Check-in is closed for this session.",
    "DUPLICATE_ATTENDANCE": "Attendance is already recorded for this session.",
    "FUTURE_LOCATION": "The location timestamp is in the future.",
    "STALE_LOCATION": "The location fix is too old. Request a new location and try again.",
    "POOR_GPS_ACCURACY": (
        "The GPS accuracy is too low. Move to an open area and try again."
    ),
    "OUTSIDE_GEOFENCE": "You are outside the attendance area.",
    "MOCK_LOCATION_DETECTED": "Mock location was detected. Disable it and try again.",
}


@dataclass(frozen=True)
class LocationEvaluation:
    decision: AttemptDecision
    reasons: list[str]
    risk_score: int


@dataclass(frozen=True)
class CheckInError:
    code: str
    message: str
    details: dict[str, Any]


@dataclass(frozen=True)
class CheckInResult:
    status_code: int
    response: CheckInResponse | None = None
    error: CheckInError | None = None


def _rejection_message(code: str) -> str:
    return _REJECTION_MESSAGES.get(code, "The check-in was rejected.")


def evaluate_location(
    *,
    accuracy_m: float,
    distance_m: float,
    radius_m: int,
    location_age_s: float,
    mock_location: bool,
    mock_app_op_enabled: bool | None,
    developer_options_enabled: bool | None,
    movement_speed_mps: float | None,
) -> LocationEvaluation:
    """Apply the frozen location and risk decision matrix.

    This function is deliberately pure so the threshold rules can be tested
    without a database. The service computes the authoritative distance and the
    movement speed before calling it.
    """

    hard: list[str] = []
    soft: list[str] = []

    if location_age_s < -settings.future_tolerance_s:
        hard.append("FUTURE_LOCATION")
    if location_age_s > settings.max_location_age_s:
        hard.append("STALE_LOCATION")

    accuracy_too_poor = accuracy_m > settings.max_accuracy_m
    if accuracy_too_poor:
        hard.append("POOR_GPS_ACCURACY")

    outside = distance_m > radius_m + accuracy_m
    if outside:
        hard.append("OUTSIDE_GEOFENCE")

    if mock_location:
        hard.append("MOCK_LOCATION_DETECTED")

    if settings.verified_accuracy_m < accuracy_m <= settings.max_accuracy_m:
        soft.append("POOR_GPS_ACCURACY")

    if (
        not outside
        and not accuracy_too_poor
        and (distance_m > radius_m or distance_m + accuracy_m > radius_m)
    ):
        soft.append("BOUNDARY_UNCERTAINTY")

    if mock_app_op_enabled:
        soft.append("MOCK_APP_OP_ENABLED")
    if developer_options_enabled:
        soft.append("DEVELOPER_OPTIONS_ENABLED")
    if movement_speed_mps is not None and movement_speed_mps > settings.impossible_speed_mps:
        soft.append("IMPOSSIBLE_MOVEMENT")

    reasons: list[str] = []
    for reason in [*hard, *soft]:
        if reason not in reasons:
            reasons.append(reason)

    if hard:
        decision = AttemptDecision.REJECTED
    elif reasons:
        decision = AttemptDecision.FLAGGED
    else:
        decision = AttemptDecision.ACCEPTED

    risk_score = min(100, sum(RISK_WEIGHTS.get(reason, 0) for reason in reasons))
    return LocationEvaluation(decision=decision, reasons=reasons, risk_score=risk_score)


def _is_enrolled(db: Session, class_id: uuid.UUID, student_id: uuid.UUID) -> bool:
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


def _lock_session(db: Session, session_id: uuid.UUID) -> None:
    if db.get_bind().dialect.name != "postgresql":
        return
    db.execute(
        select(AttendanceSession.id)
        .where(AttendanceSession.id == session_id)
        .with_for_update()
    ).scalar_one()


def _lock_request_id(db: Session, request_id: uuid.UUID) -> None:
    """Serialize retries of the same idempotency key across sessions.

    The session row lock serializes check-ins for one session, but a reused
    request ID could otherwise race on two different sessions. This lock is
    transaction-scoped and released by the request's commit or rollback. The
    unique constraint on ``attendance_attempts.request_id`` remains the final
    database guard.
    """

    if db.get_bind().dialect.name != "postgresql":
        return
    key = int.from_bytes(request_id.bytes[:8], "big", signed=True)
    db.execute(select(func.pg_advisory_xact_lock(key)))


def _resolve_device(
    db: Session,
    *,
    actor: User,
    claims: AccessTokenClaims,
    installation_id: str | None,
    now: datetime,
) -> Device:
    if not installation_id:
        raise AppError(
            403,
            "DEVICE_NOT_BOUND",
            "A bound device is required for GPS check-in.",
        )
    try:
        installation_uuid = uuid.UUID(installation_id)
    except (AttributeError, TypeError, ValueError) as exc:
        raise AppError(
            403,
            "DEVICE_NOT_BOUND",
            "The installation identifier is invalid.",
        ) from exc

    if claims.device_id is None:
        raise AppError(
            403,
            "DEVICE_NOT_BOUND",
            "This access token is not bound to a device. Sign in from the app.",
        )

    installation_hash = hash_installation_id(installation_uuid)
    device = db.scalar(
        select(Device).where(
            Device.installation_id_hash == installation_hash,
            Device.user_id == actor.id,
        )
    )
    if device is None:
        raise AppError(
            403,
            "DEVICE_NOT_BOUND",
            "This installation is not bound to your account.",
        )
    if not device.is_active:
        raise AppError(
            403,
            "DEVICE_REVOKED",
            "This device has been revoked. Ask an administrator to reactivate it.",
        )
    if device.id != claims.device_id:
        raise AppError(
            403,
            "DEVICE_NOT_BOUND",
            "The installation header does not match the authenticated device.",
        )

    device.last_seen_at = now
    return device


def _movement_speed(
    db: Session,
    *,
    student_id: uuid.UUID,
    location_timestamp: datetime,
    latitude: float,
    longitude: float,
    now: datetime,
) -> tuple[float | None, dict[str, Any]]:
    previous = db.scalar(
        select(AttendanceAttempt)
        .where(AttendanceAttempt.student_id == student_id)
        .order_by(
            AttendanceAttempt.submitted_at.desc(),
            AttendanceAttempt.id.desc(),
        )
        .limit(1)
    )
    if previous is None:
        return None, {
            "previous_attempt_id": None,
            "seconds_since_previous": None,
            "movement_distance_m": None,
            "speed_mps": None,
        }

    previous_submitted = as_aware_utc(previous.submitted_at)
    if now - previous_submitted > timedelta(seconds=settings.impossible_travel_window_s):
        return None, {
            "previous_attempt_id": str(previous.id),
            "seconds_since_previous": None,
            "movement_distance_m": None,
            "speed_mps": None,
            "previous_attempt_ignored": "OUTSIDE_WINDOW",
        }

    previous_location_time = as_aware_utc(previous.location_timestamp)
    elapsed_s = (location_timestamp - previous_location_time).total_seconds()
    if elapsed_s <= 0:
        return None, {
            "previous_attempt_id": str(previous.id),
            "seconds_since_previous": round(elapsed_s, 3),
            "movement_distance_m": None,
            "speed_mps": None,
        }

    movement_m = haversine_m(
        previous.latitude,
        previous.longitude,
        latitude,
        longitude,
    )
    speed_mps = movement_m / elapsed_s
    return speed_mps, {
        "previous_attempt_id": str(previous.id),
        "seconds_since_previous": round(elapsed_s, 3),
        "movement_distance_m": round(movement_m, 3),
        "speed_mps": round(speed_mps, 3),
    }


def _insert_attempt(
    db: Session,
    *,
    payload: CheckInRequest,
    payload_hash: str,
    session_id: uuid.UUID,
    student_id: uuid.UUID,
    device_id: uuid.UUID,
    location_timestamp: datetime,
    distance_m: float | None,
    decision: AttemptDecision,
    reasons: list[str],
    risk_score: int | None,
    signals: dict[str, Any],
    now: datetime,
    request: Request | None,
) -> AttendanceAttempt:
    attempt = AttendanceAttempt(
        request_id=payload.request_id,
        payload_hash=payload_hash,
        session_id=session_id,
        student_id=student_id,
        device_id=device_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_point=point_value(db, payload.latitude, payload.longitude),
        accuracy_m=payload.accuracy_m,
        location_timestamp=location_timestamp,
        submitted_at=now,
        distance_m=distance_m,
        decision=decision,
        risk_score=risk_score,
        reasons=reasons,
        signals=signals,
        ip_address=request_ip(request),
        user_agent=request_user_agent(request),
    )
    db.add(attempt)
    db.flush()
    return attempt


def _write_check_in_audit(
    db: Session,
    *,
    actor: User,
    attempt: AttendanceAttempt,
    action: str,
    request: Request | None,
) -> None:
    write_audit(
        db,
        actor_id=actor.id,
        action=action,
        entity_type="attendance_attempt",
        entity_id=attempt.id,
        details={
            "session_id": str(attempt.session_id),
            "decision": enum_value(attempt.decision),
            "reasons": list(attempt.reasons or []),
            "risk_score": attempt.risk_score,
        },
        request=request,
    )


def _success_result(
    attempt: AttendanceAttempt,
    attendance: Attendance,
    *,
    idempotent_replay: bool,
) -> CheckInResult:
    decision = enum_value(attempt.decision)
    if decision == AttemptDecision.ACCEPTED.value:
        attendance_status = AttendanceStatus.GPS_VERIFIED
        message = "Attendance recorded."
        status_code = 201
    else:
        attendance_status = AttendanceStatus.FLAGGED_FOR_REVIEW
        message = "Attendance is pending faculty review."
        status_code = 202

    return CheckInResult(
        status_code=status_code,
        response=CheckInResponse(
            attempt_id=attempt.id,
            attendance_id=attendance.id,
            status=attendance_status,
            method=AttendanceMethod.GPS,
            distance_m=float(attempt.distance_m or 0.0),
            accuracy_m=float(attempt.accuracy_m),
            message=message,
            reasons=list(attempt.reasons or []),
            idempotent_replay=idempotent_replay,
        ),
    )


def _error_result(
    attempt: AttendanceAttempt,
    record: SessionRecord,
    *,
    status_code: int,
    extra_details: dict[str, Any] | None = None,
    idempotent_replay: bool = False,
) -> CheckInResult:
    reasons = list(attempt.reasons or [])
    code = reasons[0] if reasons else "CONFLICT"
    details: dict[str, Any] = {
        "attempt_id": str(attempt.id),
        "distance_m": attempt.distance_m,
        "radius_m": record.attendance_session.radius_m_snapshot,
        "reasons": reasons,
        "idempotent_replay": idempotent_replay,
        **(extra_details or {}),
    }
    return CheckInResult(
        status_code=status_code,
        error=CheckInError(
            code=code,
            message=_rejection_message(code),
            details=details,
        ),
    )


def _replay_result(
    db: Session,
    attempt: AttendanceAttempt,
    record: SessionRecord,
) -> CheckInResult:
    decision = enum_value(attempt.decision)
    if decision in (AttemptDecision.ACCEPTED.value, AttemptDecision.FLAGGED.value):
        attendance = db.scalar(
            select(Attendance).where(Attendance.attempt_id == attempt.id)
        )
        if attendance is None:
            logger.error(
                "attempt %s has decision %s but no attendance row",
                attempt.id,
                decision,
            )
            raise AppError(
                409,
                "CONFLICT",
                "The original check-in result is no longer available.",
            )
        return _success_result(attempt, attendance, idempotent_replay=True)

    extra: dict[str, Any] = {}
    signals = attempt.signals or {}
    for key in ("session_status", "starts_at", "ends_at", "server_time"):
        if key in signals:
            extra[key] = signals[key]
    if attempt.reasons and attempt.reasons[0] == "DUPLICATE_ATTENDANCE":
        existing = db.scalar(
            select(Attendance).where(
                Attendance.session_id == attempt.session_id,
                Attendance.student_id == attempt.student_id,
            )
        )
        if existing is not None:
            extra["attendance_id"] = str(existing.id)
            extra["attendance_status"] = enum_value(existing.status)
    status_code = (
        409
        if attempt.reasons and attempt.reasons[0] == "DUPLICATE_ATTENDANCE"
        else 422
    )
    return _error_result(
        attempt,
        record,
        status_code=status_code,
        extra_details=extra,
        idempotent_replay=True,
    )


def check_in(
    db: Session,
    payload: CheckInRequest,
    *,
    actor: User,
    claims: AccessTokenClaims,
    installation_id: str | None,
    request: Request | None = None,
    now: datetime | None = None,
) -> CheckInResult:
    """Evaluate a student GPS check-in and persist the attempt.

    The caller commits the transaction. Rejected business outcomes are returned
    as results rather than exceptions so the attempt evidence is committed.
    """

    server_now = as_aware_utc(now or utcnow())
    payload_hash = canonical_payload_hash(payload.model_dump(mode="json"))
    _lock_request_id(db, payload.request_id)

    record = get_session_record(db, payload.session_id)
    attendance_session = record.attendance_session
    _lock_session(db, attendance_session.id)

    if not _is_enrolled(db, attendance_session.class_id, actor.id):
        raise AppError(
            403,
            "NOT_ENROLLED",
            "You are not actively enrolled in this class.",
        )

    device = _resolve_device(
        db,
        actor=actor,
        claims=claims,
        installation_id=installation_id,
        now=server_now,
    )
    if payload.app_version is not None:
        device.app_version = payload.app_version

    existing_attempt = db.scalar(
        select(AttendanceAttempt).where(
            AttendanceAttempt.request_id == payload.request_id
        )
    )
    if existing_attempt is not None:
        if (
            existing_attempt.student_id != actor.id
            or existing_attempt.payload_hash != payload_hash
        ):
            raise AppError(
                409,
                "IDEMPOTENCY_KEY_REUSED",
                "This request ID was already used with a different payload.",
            )
        return _replay_result(db, existing_attempt, record)

    session_status = enum_value(attendance_session.status)
    starts_at = as_aware_utc(attendance_session.starts_at)
    ends_at = as_aware_utc(attendance_session.ends_at)
    location_timestamp = as_aware_utc(payload.location_timestamp)

    if (
        session_status != SessionStatus.OPEN.value
        or server_now < starts_at
        or server_now > ends_at
    ):
        attempt = _insert_attempt(
            db,
            payload=payload,
            payload_hash=payload_hash,
            session_id=attendance_session.id,
            student_id=actor.id,
            device_id=device.id,
            location_timestamp=location_timestamp,
            distance_m=None,
            decision=AttemptDecision.REJECTED,
            reasons=["SESSION_WINDOW_CLOSED"],
            risk_score=RISK_WEIGHTS["SESSION_WINDOW_CLOSED"],
            signals={
                "session_status": session_status,
                "starts_at": starts_at.isoformat(),
                "ends_at": ends_at.isoformat(),
                "server_time": server_now.isoformat(),
                "rules": ["SESSION_WINDOW_CLOSED"],
            },
            now=server_now,
            request=request,
        )
        _write_check_in_audit(
            db,
            actor=actor,
            attempt=attempt,
            action="GPS_CHECK_IN_REJECTED",
            request=request,
        )
        return _error_result(
            attempt,
            record,
            status_code=422,
            extra_details={
                "session_status": session_status,
                "starts_at": starts_at.isoformat(),
                "ends_at": ends_at.isoformat(),
                "server_time": server_now.isoformat(),
            },
        )

    existing_attendance = db.scalar(
        select(Attendance).where(
            Attendance.session_id == attendance_session.id,
            Attendance.student_id == actor.id,
        )
    )
    if existing_attendance is not None:
        attempt = _insert_attempt(
            db,
            payload=payload,
            payload_hash=payload_hash,
            session_id=attendance_session.id,
            student_id=actor.id,
            device_id=device.id,
            location_timestamp=location_timestamp,
            distance_m=None,
            decision=AttemptDecision.REJECTED,
            reasons=["DUPLICATE_ATTENDANCE"],
            risk_score=RISK_WEIGHTS["DUPLICATE_ATTENDANCE"],
            signals={
                "session_status": session_status,
                "existing_attendance_id": str(existing_attendance.id),
                "existing_attendance_status": enum_value(existing_attendance.status),
                "server_time": server_now.isoformat(),
                "rules": ["DUPLICATE_ATTENDANCE"],
            },
            now=server_now,
            request=request,
        )
        _write_check_in_audit(
            db,
            actor=actor,
            attempt=attempt,
            action="GPS_CHECK_IN_REJECTED",
            request=request,
        )
        return _error_result(
            attempt,
            record,
            status_code=409,
            extra_details={
                "attendance_id": str(existing_attendance.id),
                "attendance_status": enum_value(existing_attendance.status),
            },
        )

    distance_m, distance_source = session_center_distance_m(
        db,
        session_id=attendance_session.id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        center_latitude=record.latitude,
        center_longitude=record.longitude,
    )
    location_age_s = (server_now - location_timestamp).total_seconds()
    movement_speed, movement_signals = _movement_speed(
        db,
        student_id=actor.id,
        location_timestamp=location_timestamp,
        latitude=payload.latitude,
        longitude=payload.longitude,
        now=server_now,
    )
    evaluation = evaluate_location(
        accuracy_m=payload.accuracy_m,
        distance_m=distance_m,
        radius_m=attendance_session.radius_m_snapshot,
        location_age_s=location_age_s,
        mock_location=payload.mock_location,
        mock_app_op_enabled=payload.mock_app_op_enabled,
        developer_options_enabled=payload.developer_options_enabled,
        movement_speed_mps=movement_speed,
    )

    signals: dict[str, Any] = {
        "provider": payload.location_provider,
        "mock_location": payload.mock_location,
        "mock_app_op_enabled": payload.mock_app_op_enabled,
        "developer_options_enabled": payload.developer_options_enabled,
        "app_version": payload.app_version,
        "platform": payload.platform,
        "location_age_s": round(location_age_s, 3),
        "accuracy_m": payload.accuracy_m,
        "distance_m": round(distance_m, 3),
        "distance_source": distance_source,
        "radius_m": attendance_session.radius_m_snapshot,
        "session_status": session_status,
        "server_time": server_now.isoformat(),
        "rules": evaluation.reasons,
        **movement_signals,
    }

    attempt = _insert_attempt(
        db,
        payload=payload,
        payload_hash=payload_hash,
        session_id=attendance_session.id,
        student_id=actor.id,
        device_id=device.id,
        location_timestamp=location_timestamp,
        distance_m=distance_m,
        decision=evaluation.decision,
        reasons=evaluation.reasons,
        risk_score=evaluation.risk_score,
        signals=signals,
        now=server_now,
        request=request,
    )

    if evaluation.decision == AttemptDecision.REJECTED:
        _write_check_in_audit(
            db,
            actor=actor,
            attempt=attempt,
            action="GPS_CHECK_IN_REJECTED",
            request=request,
        )
        return _error_result(attempt, record, status_code=422)

    attendance_status = (
        AttendanceStatus.GPS_VERIFIED
        if evaluation.decision == AttemptDecision.ACCEPTED
        else AttendanceStatus.FLAGGED_FOR_REVIEW
    )
    attendance = Attendance(
        session_id=attendance_session.id,
        student_id=actor.id,
        attempt_id=attempt.id,
        status=attendance_status,
        method=AttendanceMethod.GPS,
        recorded_at=server_now,
    )
    db.add(attendance)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return _resolve_attendance_race(
            db,
            payload=payload,
            payload_hash=payload_hash,
            actor=actor,
            record=record,
        )

    _write_check_in_audit(
        db,
        actor=actor,
        attempt=attempt,
        action=(
            "GPS_CHECK_IN_ACCEPTED"
            if evaluation.decision == AttemptDecision.ACCEPTED
            else "GPS_CHECK_IN_FLAGGED"
        ),
        request=request,
    )
    return _success_result(attempt, attendance, idempotent_replay=False)


def _resolve_attendance_race(
    db: Session,
    *,
    payload: CheckInRequest,
    payload_hash: str,
    actor: User,
    record: SessionRecord,
) -> CheckInResult:
    existing_attempt = db.scalar(
        select(AttendanceAttempt).where(
            AttendanceAttempt.request_id == payload.request_id
        )
    )
    if existing_attempt is not None:
        if (
            existing_attempt.student_id != actor.id
            or existing_attempt.payload_hash != payload_hash
        ):
            raise AppError(
                409,
                "IDEMPOTENCY_KEY_REUSED",
                "This request ID was already used with a different payload.",
            )
        return _replay_result(db, existing_attempt, record)

    existing_attendance = db.scalar(
        select(Attendance).where(
            Attendance.session_id == record.attendance_session.id,
            Attendance.student_id == actor.id,
        )
    )
    if existing_attendance is not None:
        return CheckInResult(
            status_code=409,
            error=CheckInError(
                code="DUPLICATE_ATTENDANCE",
                message=_rejection_message("DUPLICATE_ATTENDANCE"),
                details={
                    "attendance_id": str(existing_attendance.id),
                    "attendance_status": enum_value(existing_attendance.status),
                    "reasons": ["DUPLICATE_ATTENDANCE"],
                    "idempotent_replay": False,
                },
            ),
        )

    raise AppError(
        409,
        "CONFLICT",
        "The check-in could not be completed. Please retry.",
    )


def _get_student(db: Session, student_id: uuid.UUID) -> User:
    student = db.get(User, student_id)
    if (
        student is None
        or enum_value(student.role) != UserRole.STUDENT.value
        or not student.is_active
    ):
        raise AppError(404, "NOT_FOUND", "Student not found.")
    return student


def _duplicate_attendance_error(existing: Attendance) -> AppError:
    status_value = enum_value(existing.status)
    message = "Attendance is already recorded for this session."
    if status_value == AttendanceStatus.FLAGGED_FOR_REVIEW.value:
        message = (
            "Attendance is already recorded and flagged for review. "
            "Use the review endpoint instead."
        )
    return AppError(
        409,
        "DUPLICATE_ATTENDANCE",
        message,
        details={
            "attendance_id": str(existing.id),
            "attendance_status": status_value,
            "method": enum_value(existing.method),
        },
    )


def _write_manual_override_audit(
    db: Session,
    *,
    actor: User,
    record: SessionRecord,
    request: Request | None,
) -> None:
    session_id = record.attendance_session.id
    enrolled = (
        db.scalar(
            select(func.count())
            .select_from(Enrollment)
            .where(
                Enrollment.class_id == record.course.id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
        )
        or 0
    )
    manual_count = (
        db.scalar(
            select(func.count())
            .select_from(Attendance)
            .where(
                Attendance.session_id == session_id,
                Attendance.method == AttendanceMethod.MANUAL,
                Attendance.status == AttendanceStatus.MANUAL_VERIFIED,
            )
        )
        or 0
    )
    ratio = manual_count / enrolled if enrolled else 0.0
    if ratio <= settings.manual_override_warn_ratio:
        return

    write_audit(
        db,
        actor_id=actor.id,
        action="MANUAL_OVERRIDE_THRESHOLD_EXCEEDED",
        entity_type="session",
        entity_id=session_id,
        details={
            "manual_count": manual_count,
            "enrolled": enrolled,
            "manual_ratio": round(ratio, 4),
            "threshold": settings.manual_override_warn_ratio,
        },
        request=request,
    )


def record_manual_attendance(
    db: Session,
    payload: ManualAttendanceRequest,
    *,
    actor: User,
    request: Request | None = None,
    now: datetime | None = None,
) -> ManualAttendanceResponse:
    """Record faculty-verified attendance inside the frozen grace window.

    The caller commits the transaction. The session row lock serializes manual
    entries and check-ins for the same session on PostgreSQL, and the unique
    ``(session_id, student_id)`` constraint remains the final duplicate guard.
    """

    server_now = as_aware_utc(now or utcnow())
    record = get_session_record(db, payload.session_id)
    attendance_session = record.attendance_session
    _lock_session(db, attendance_session.id)

    if attendance_session.faculty_id != actor.id:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Only the faculty assigned to this class may record manual attendance.",
        )

    session_status = enum_value(attendance_session.status)
    ends_at = as_aware_utc(attendance_session.ends_at)
    grace_ends_at = ends_at + timedelta(minutes=settings.manual_grace_minutes)
    if session_status != SessionStatus.OPEN.value:
        raise AppError(
            409,
            "SESSION_NOT_OPEN",
            "Manual attendance requires an open session.",
            details={
                "session_status": session_status,
                "ends_at": ends_at.isoformat(),
                "server_time": server_now.isoformat(),
            },
        )
    if server_now > grace_ends_at:
        raise AppError(
            422,
            "SESSION_WINDOW_CLOSED",
            "The manual attendance window for this session has closed.",
            details={
                "session_status": session_status,
                "ends_at": ends_at.isoformat(),
                "grace_ends_at": grace_ends_at.isoformat(),
                "grace_minutes": settings.manual_grace_minutes,
                "server_time": server_now.isoformat(),
            },
        )

    _get_student(db, payload.student_id)
    if not _is_enrolled(db, record.course.id, payload.student_id):
        raise AppError(
            403,
            "NOT_ENROLLED",
            "The student is not actively enrolled in this class.",
        )

    existing = db.scalar(
        select(Attendance).where(
            Attendance.session_id == attendance_session.id,
            Attendance.student_id == payload.student_id,
        )
    )
    if existing is not None:
        raise _duplicate_attendance_error(existing)

    attendance = Attendance(
        session_id=attendance_session.id,
        student_id=payload.student_id,
        attempt_id=None,
        status=AttendanceStatus.MANUAL_VERIFIED,
        method=AttendanceMethod.MANUAL,
        verified_by=actor.id,
        manual_reason_code=payload.reason_code,
        manual_reason_note=payload.reason_note,
        recorded_at=server_now,
        updated_at=server_now,
    )
    db.add(attendance)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        existing = db.scalar(
            select(Attendance).where(
                Attendance.session_id == payload.session_id,
                Attendance.student_id == payload.student_id,
            )
        )
        if existing is not None:
            raise _duplicate_attendance_error(existing) from exc
        raise AppError(
            409,
            "CONFLICT",
            "The manual attendance could not be recorded. Please retry.",
        ) from exc

    write_audit(
        db,
        actor_id=actor.id,
        action="MANUAL_ATTENDANCE_CREATED",
        entity_type="attendance",
        entity_id=attendance.id,
        details={
            "session_id": str(attendance_session.id),
            "student_id": str(payload.student_id),
            "reason_code": payload.reason_code.value,
            "reason_note": payload.reason_note,
            "recorded_at": server_now.isoformat(),
        },
        request=request,
    )
    _write_manual_override_audit(db, actor=actor, record=record, request=request)

    return ManualAttendanceResponse(
        attendance_id=attendance.id,
        status=AttendanceStatus.MANUAL_VERIFIED,
        method=AttendanceMethod.MANUAL,
        verified_by=actor.id,
        manual_reason_code=payload.reason_code,
        manual_reason_note=payload.reason_note,
        recorded_at=server_now,
    )


def review_attendance(
    db: Session,
    attendance_id: uuid.UUID,
    payload: AttendanceReviewRequest,
    *,
    actor: User,
    request: Request | None = None,
    now: datetime | None = None,
) -> AttendanceReviewResponse:
    """Approve or reject a flagged attendance row exactly once."""

    server_now = as_aware_utc(now or utcnow())
    statement = select(Attendance).where(Attendance.id == attendance_id)
    if db.get_bind().dialect.name == "postgresql":
        statement = statement.with_for_update()
    attendance = db.scalar(statement)
    if attendance is None:
        raise AppError(404, "NOT_FOUND", "Attendance not found.")

    record = get_session_record(db, attendance.session_id)
    role = enum_value(actor.role)
    if role == UserRole.FACULTY.value:
        if record.attendance_session.faculty_id != actor.id:
            raise AppError(
                403,
                "AUTH_FORBIDDEN",
                "Only the assigned faculty member or an administrator may review this attendance.",
            )
    elif role != UserRole.ADMIN.value:
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "Only the assigned faculty member or an administrator may review this attendance.",
        )

    previous_status = enum_value(attendance.status)
    if previous_status != AttendanceStatus.FLAGGED_FOR_REVIEW.value:
        raise AppError(
            409,
            "REVIEW_NOT_ALLOWED",
            "Only attendance flagged for review can be approved or rejected.",
            details={"attendance_status": previous_status},
        )

    approved = payload.decision == ReviewDecision.APPROVE
    attendance.status = (
        AttendanceStatus.MANUAL_VERIFIED if approved else AttendanceStatus.REJECTED
    )
    attendance.verified_by = actor.id
    attendance.review_note = payload.reason
    attendance.updated_at = server_now

    write_audit(
        db,
        actor_id=actor.id,
        action=(
            "FLAGGED_ATTENDANCE_APPROVED"
            if approved
            else "FLAGGED_ATTENDANCE_REJECTED"
        ),
        entity_type="attendance",
        entity_id=attendance.id,
        details={
            "session_id": str(attendance.session_id),
            "student_id": str(attendance.student_id),
            "previous_status": previous_status,
            "decision": payload.decision.value,
            "review_note": payload.reason,
        },
        request=request,
    )

    return AttendanceReviewResponse(
        attendance_id=attendance.id,
        status=attendance.status,
        method=AttendanceMethod.GPS,
        verified_by=actor.id,
        review_note=payload.reason,
        updated_at=server_now,
    )


def get_session_for_faculty_admin(
    db: Session,
    session_id: uuid.UUID,
    *,
    actor: User,
) -> SessionRecord:
    record = get_session_record(db, session_id)
    role = enum_value(actor.role)
    if role == UserRole.ADMIN.value:
        return record
    if (
        role == UserRole.FACULTY.value
        and record.attendance_session.faculty_id == actor.id
    ):
        return record
    raise AppError(
        403,
        "AUTH_FORBIDDEN",
        "Only an administrator or the assigned faculty member may view this.",
    )


def get_session_attendance(
    db: Session, record: SessionRecord
) -> SessionAttendanceResponse:
    session_id = record.attendance_session.id
    rows = db.execute(
        select(
            Enrollment.student_id,
            User.roll_number,
            User.full_name,
            Attendance.id,
            Attendance.status,
            Attendance.method,
            Attendance.recorded_at,
        )
        .join(User, User.id == Enrollment.student_id)
        .outerjoin(
            Attendance,
            (Attendance.session_id == session_id)
            & (Attendance.student_id == Enrollment.student_id),
        )
        .where(
            Enrollment.class_id == record.course.id,
            Enrollment.status == EnrollmentStatus.ACTIVE,
        )
        .order_by(User.roll_number.asc(), User.full_name.asc())
    ).all()

    counts = {
        "enrolled": len(rows),
        "gps_verified": 0,
        "manual_verified": 0,
        "flagged": 0,
        "absent": 0,
    }
    students: list[SessionAttendanceStudent] = []
    for row in rows:
        status = row.status
        status_value = enum_value(status) if status is not None else None
        if status_value == AttendanceStatus.GPS_VERIFIED.value:
            counts["gps_verified"] += 1
        elif status_value == AttendanceStatus.MANUAL_VERIFIED.value:
            counts["manual_verified"] += 1
        elif status_value == AttendanceStatus.FLAGGED_FOR_REVIEW.value:
            counts["flagged"] += 1
        else:
            counts["absent"] += 1

        students.append(
            SessionAttendanceStudent(
                student_id=row.student_id,
                roll_number=row.roll_number,
                full_name=row.full_name,
                attendance_id=row.id,
                attendance_status=status,
                method=row.method,
                recorded_at=row.recorded_at,
            )
        )

    return SessionAttendanceResponse(
        session=SessionAttendanceSession(
            id=session_id,
            class_id=record.course.id,
            status=record.attendance_session.status,
        ),
        counts=SessionAttendanceCounts(**counts),
        students=students,
    )


def list_session_attempts(
    db: Session,
    *,
    session_id: uuid.UUID,
    decision: AttemptDecision | None,
    student_id: uuid.UUID | None,
    offset: int,
    limit: int,
) -> tuple[list[SessionAttemptItem], int]:
    conditions = [AttendanceAttempt.session_id == session_id]
    if decision is not None:
        conditions.append(AttendanceAttempt.decision == decision)
    if student_id is not None:
        conditions.append(AttendanceAttempt.student_id == student_id)

    total = (
        db.scalar(
            select(func.count())
            .select_from(AttendanceAttempt)
            .where(*conditions)
        )
        or 0
    )
    rows = db.execute(
        select(AttendanceAttempt, User)
        .join(User, User.id == AttendanceAttempt.student_id)
        .where(*conditions)
        .order_by(
            AttendanceAttempt.submitted_at.desc(),
            AttendanceAttempt.id.desc(),
        )
        .offset(offset)
        .limit(limit)
    ).all()

    items = [
        SessionAttemptItem(
            attempt_id=attempt.id,
            student=AttemptStudent(
                id=user.id,
                roll_number=user.roll_number,
                full_name=user.full_name,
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
        for attempt, user in rows
    ]
    return items, total


def list_attendance_history(
    db: Session,
    *,
    actor: User,
    class_id: uuid.UUID | None,
    session_id: uuid.UUID | None,
    student_id: uuid.UUID | None,
    status: AttendanceStatus | None,
    from_date: date | None,
    to_date: date | None,
    offset: int,
    limit: int,
) -> tuple[list[AttendanceHistoryItem], int]:
    """Return final attendance rows scoped to the actor's role.

    Students always see only their own rows. A supplied ``student_id`` is
    ignored for students rather than allowing them to probe another student's
    history. Faculty see rows from sessions they own; administrators see all.
    Date filters apply to ``attendance.recorded_at`` in UTC.
    """

    if from_date is not None and to_date is not None and to_date < from_date:
        raise AppError(
            422, "VALIDATION_ERROR", "to_date must not be before from_date."
        )

    role = enum_value(actor.role)
    conditions = []
    if role == UserRole.STUDENT.value:
        conditions.append(Attendance.student_id == actor.id)
    elif role == UserRole.FACULTY.value:
        conditions.append(AttendanceSession.faculty_id == actor.id)
        if student_id is not None:
            conditions.append(Attendance.student_id == student_id)
    elif role == UserRole.ADMIN.value:
        if student_id is not None:
            conditions.append(Attendance.student_id == student_id)
    else:
        raise AppError(403, "AUTH_FORBIDDEN", "This role cannot view attendance history.")

    if class_id is not None:
        conditions.append(AttendanceSession.class_id == class_id)
    if session_id is not None:
        conditions.append(Attendance.session_id == session_id)
    if status is not None:
        conditions.append(Attendance.status == status)
    if from_date is not None:
        conditions.append(
            Attendance.recorded_at >= datetime.combine(from_date, time.min, tzinfo=UTC)
        )
    if to_date is not None:
        conditions.append(
            Attendance.recorded_at
            < datetime.combine(to_date + timedelta(days=1), time.min, tzinfo=UTC)
        )

    count_statement = (
        select(func.count())
        .select_from(Attendance)
        .join(AttendanceSession, AttendanceSession.id == Attendance.session_id)
        .join(CourseClass, CourseClass.id == AttendanceSession.class_id)
        .where(*conditions)
    )
    total = db.scalar(count_statement) or 0

    rows = db.execute(
        select(Attendance, AttendanceSession, CourseClass, User)
        .join(AttendanceSession, AttendanceSession.id == Attendance.session_id)
        .join(CourseClass, CourseClass.id == AttendanceSession.class_id)
        .join(User, User.id == Attendance.student_id)
        .where(*conditions)
        .order_by(Attendance.recorded_at.desc(), Attendance.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    items = [
        AttendanceHistoryItem(
            attendance_id=attendance.id,
            session_id=attendance.session_id,
            class_=AttendanceHistoryClass(
                id=course.id,
                code=course.code,
                name=course.name,
            ),
            student=AttendanceHistoryStudent(
                id=student.id,
                roll_number=student.roll_number,
                full_name=student.full_name,
            ),
            status=attendance.status,
            method=attendance.method,
            recorded_at=attendance.recorded_at,
        )
        for attendance, _session, course, student in rows
    ]
    return items, total
