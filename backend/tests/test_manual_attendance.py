from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models.attendance import Attendance, AttendanceAttempt
from app.models.audit import AuditLog
from app.models.enums import (
    AttendanceMethod,
    AttendanceStatus,
    ManualReasonCode,
)
from app.models.session import Session as AttendanceSession
from tests.test_checkin import (
    build_context as build_checkin_context,
)
from tests.test_checkin import (
    check_in_payload as make_check_in_payload,
)
from tests.test_checkin import (
    submit_check_in as submit_gps_check_in,
)
from tests.test_classes import (
    FACULTY_PASSWORD,
    create_faculty,
    create_student,
    enrol,
    login_headers,
)
from tests.test_sessions import action


def manual_payload(
    session_id: str,
    student_id: str,
    *,
    reason_code: str = "BATTERY_DEAD",
    reason_note: str | None = "Student showed college ID; phone battery was dead.",
) -> dict:
    return {
        "session_id": session_id,
        "student_id": student_id,
        "reason_code": reason_code,
        "reason_note": reason_note,
    }


def submit_manual(
    client: TestClient,
    headers: dict[str, str],
    payload: dict,
):
    return client.post("/api/v1/attendance/manual", headers=headers, json=payload)


def submit_review(
    client: TestClient,
    headers: dict[str, str],
    attendance_id: str,
    *,
    decision: str,
    reason: str = "Faculty verified the student's presence.",
):
    return client.post(
        f"/api/v1/attendance/{attendance_id}/review",
        headers=headers,
        json={"decision": decision, "reason": reason},
    )


def test_manual_attendance_records_manual_verified_and_audit(
    client: TestClient, admin, db
) -> None:
    ctx = build_checkin_context(client, admin)
    response = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], ctx["student"]["id"]),
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "MANUAL_VERIFIED"
    assert body["method"] == "MANUAL"
    assert body["verified_by"] == ctx["faculty"]["id"]
    assert body["manual_reason_code"] == "BATTERY_DEAD"
    assert body["manual_reason_note"].startswith("Student showed")
    assert body["recorded_at"]

    attendance = db.get(Attendance, uuid.UUID(body["attendance_id"]))
    assert attendance is not None
    assert attendance.status == AttendanceStatus.MANUAL_VERIFIED
    assert attendance.method == AttendanceMethod.MANUAL
    assert attendance.attempt_id is None
    assert attendance.verified_by == uuid.UUID(ctx["faculty"]["id"])
    assert attendance.manual_reason_code == ManualReasonCode.BATTERY_DEAD
    assert attendance.manual_reason_note.startswith("Student showed")
    assert attendance.review_note is None
    assert attendance.updated_at is not None

    audit = db.scalar(
        select(AuditLog).where(AuditLog.action == "MANUAL_ATTENDANCE_CREATED")
    )
    assert audit is not None
    assert audit.entity_id == attendance.id
    assert audit.actor_id == uuid.UUID(ctx["faculty"]["id"])
    assert audit.details["reason_code"] == "BATTERY_DEAD"
    assert audit.details["session_id"] == ctx["session"]["id"]
    assert audit.details["student_id"] == ctx["student"]["id"]

    assert db.scalar(select(func.count()).select_from(AttendanceAttempt)) == 0

    view = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attendance",
        headers=ctx["faculty_headers"],
    )
    assert view.status_code == 200, view.text
    assert view.json()["counts"] == {
        "enrolled": 1,
        "gps_verified": 0,
        "manual_verified": 1,
        "flagged": 0,
        "absent": 0,
    }


def test_manual_attendance_role_assignment_and_student_validation(
    client: TestClient, admin
) -> None:
    ctx = build_checkin_context(client, admin)
    payload = manual_payload(ctx["session"]["id"], ctx["student"]["id"])

    student_call = submit_manual(client, ctx["student_headers"], payload)
    assert student_call.status_code == 403
    assert student_call.json()["error"]["code"] == "AUTH_FORBIDDEN"

    admin_call = submit_manual(client, ctx["admin_headers"], payload)
    assert admin_call.status_code == 403
    assert admin_call.json()["error"]["code"] == "AUTH_FORBIDDEN"

    other_faculty = create_faculty(
        client,
        ctx["admin_headers"],
        email="manual.other.faculty@attendx.edu",
        employee_id="MAN-OTHER-F1",
    )
    other_headers = login_headers(
        client, email=other_faculty["email"], password=FACULTY_PASSWORD
    )
    unassigned = submit_manual(client, other_headers, payload)
    assert unassigned.status_code == 403
    assert unassigned.json()["error"]["code"] == "AUTH_FORBIDDEN"

    not_enrolled = create_student(
        client,
        ctx["admin_headers"],
        email="manual.notenrolled@attendx.edu",
        roll_number="MAN-NE-1",
    )
    not_enrolled_call = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], not_enrolled["id"]),
    )
    assert not_enrolled_call.status_code == 403
    assert not_enrolled_call.json()["error"]["code"] == "NOT_ENROLLED"

    non_student = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], ctx["faculty"]["id"]),
    )
    assert non_student.status_code == 404
    assert non_student.json()["error"]["code"] == "NOT_FOUND"

    missing = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(str(uuid.uuid4()), ctx["student"]["id"]),
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"

    blank_other = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(
            ctx["session"]["id"],
            ctx["student"]["id"],
            reason_code="OTHER",
            reason_note="   ",
        ),
    )
    assert blank_other.status_code == 422
    assert blank_other.json()["error"]["code"] == "VALIDATION_ERROR"


def test_manual_attendance_duplicate_and_session_window(
    client: TestClient, admin, db
) -> None:
    ctx = build_checkin_context(client, admin)
    payload = manual_payload(ctx["session"]["id"], ctx["student"]["id"])
    first = submit_manual(client, ctx["faculty_headers"], payload)
    assert first.status_code == 201, first.text

    duplicate = submit_manual(client, ctx["faculty_headers"], payload)
    assert duplicate.status_code == 409
    error = duplicate.json()["error"]
    assert error["code"] == "DUPLICATE_ATTENDANCE"
    assert error["details"]["attendance_id"] == first.json()["attendance_id"]
    assert error["details"]["attendance_status"] == "MANUAL_VERIFIED"

    flagged_ctx = build_checkin_context(
        client,
        admin,
        code="MAN201-A",
        faculty_email="manual.flagged.faculty@attendx.edu",
        employee_id="MAN-FLG-F1",
        student_email="manual.flagged.student@attendx.edu",
        roll_number="MAN-FLG-1",
        installation_id="3e7a2c1d-4b5f-4a6e-8c9d-0e1f2a3b4c5d",
    )
    flagged = submit_gps_check_in(
        client,
        flagged_ctx,
        make_check_in_payload(flagged_ctx["session"]["id"], accuracy_m=35),
    )
    assert flagged.status_code == 202, flagged.text
    flagged_duplicate = submit_manual(
        client,
        flagged_ctx["faculty_headers"],
        manual_payload(
            flagged_ctx["session"]["id"], flagged_ctx["student"]["id"]
        ),
    )
    assert flagged_duplicate.status_code == 409
    flagged_error = flagged_duplicate.json()["error"]
    assert flagged_error["code"] == "DUPLICATE_ATTENDANCE"
    assert flagged_error["details"]["attendance_status"] == "FLAGGED_FOR_REVIEW"
    assert "review endpoint" in flagged_error["message"]

    closed_ctx = build_checkin_context(
        client,
        admin,
        code="MAN202-A",
        faculty_email="manual.closed.faculty@attendx.edu",
        employee_id="MAN-CLS-F1",
        student_email="manual.closed.student@attendx.edu",
        roll_number="MAN-CLS-1",
        installation_id="4f8b3d2e-5c6a-4b7f-9d0e-1f2a3b4c5d6e",
    )
    closed = action(
        client, closed_ctx["faculty_headers"], closed_ctx["session"]["id"], "close"
    )
    assert closed.status_code == 200, closed.text
    closed_call = submit_manual(
        client,
        closed_ctx["faculty_headers"],
        manual_payload(
            closed_ctx["session"]["id"], closed_ctx["student"]["id"]
        ),
    )
    assert closed_call.status_code == 409
    assert closed_call.json()["error"]["code"] == "SESSION_NOT_OPEN"

    expired_ctx = build_checkin_context(
        client,
        admin,
        code="MAN203-A",
        faculty_email="manual.expired.faculty@attendx.edu",
        employee_id="MAN-EXP-F1",
        student_email="manual.expired.student@attendx.edu",
        roll_number="MAN-EXP-1",
        installation_id="5a9c4e3f-6d7b-4c8a-8e1f-2a3b4c5d6e7f",
    )
    session = db.get(AttendanceSession, uuid.UUID(expired_ctx["session"]["id"]))
    assert session is not None
    now = datetime.now(UTC).replace(microsecond=0)
    session.starts_at = now - timedelta(minutes=120)
    session.ends_at = now - timedelta(minutes=61)
    db.commit()

    expired_call = submit_manual(
        client,
        expired_ctx["faculty_headers"],
        manual_payload(
            expired_ctx["session"]["id"], expired_ctx["student"]["id"]
        ),
    )
    assert expired_call.status_code == 422
    expired_error = expired_call.json()["error"]
    assert expired_error["code"] == "SESSION_WINDOW_CLOSED"
    assert expired_error["details"]["grace_minutes"] == 60
    assert expired_error["details"]["session_status"] == "OPEN"


def test_manual_attendance_allowed_after_end_within_grace(
    client: TestClient, admin, db
) -> None:
    ctx = build_checkin_context(client, admin)
    session = db.get(AttendanceSession, uuid.UUID(ctx["session"]["id"]))
    assert session is not None
    now = datetime.now(UTC).replace(microsecond=0)
    session.starts_at = now - timedelta(minutes=45)
    session.ends_at = now - timedelta(minutes=30)
    db.commit()

    response = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], ctx["student"]["id"]),
    )
    assert response.status_code == 201, response.text
    assert response.json()["status"] == "MANUAL_VERIFIED"


def test_flagged_attendance_can_be_approved(
    client: TestClient, admin, db
) -> None:
    ctx = build_checkin_context(client, admin)
    flagged = submit_gps_check_in(
        client,
        ctx,
        make_check_in_payload(ctx["session"]["id"], accuracy_m=35),
    )
    assert flagged.status_code == 202, flagged.text
    flagged_body = flagged.json()

    review = submit_review(
        client,
        ctx["faculty_headers"],
        flagged_body["attendance_id"],
        decision="APPROVE",
        reason="Student was present; GPS was unstable near the window.",
    )
    assert review.status_code == 200, review.text
    body = review.json()
    assert body["attendance_id"] == flagged_body["attendance_id"]
    assert body["status"] == "MANUAL_VERIFIED"
    assert body["method"] == "GPS"
    assert body["verified_by"] == ctx["faculty"]["id"]
    assert body["review_note"].startswith("Student was present")
    assert body["updated_at"]

    attendance = db.get(Attendance, uuid.UUID(body["attendance_id"]))
    assert attendance is not None
    assert attendance.status == AttendanceStatus.MANUAL_VERIFIED
    assert attendance.method == AttendanceMethod.GPS
    assert attendance.attempt_id == uuid.UUID(flagged_body["attempt_id"])
    assert attendance.verified_by == uuid.UUID(ctx["faculty"]["id"])
    assert attendance.review_note.startswith("Student was present")

    audit = db.scalar(
        select(AuditLog).where(AuditLog.action == "FLAGGED_ATTENDANCE_APPROVED")
    )
    assert audit is not None
    assert audit.entity_id == attendance.id
    assert audit.details["previous_status"] == "FLAGGED_FOR_REVIEW"
    assert audit.details["decision"] == "APPROVE"

    second = submit_review(
        client,
        ctx["faculty_headers"],
        flagged_body["attendance_id"],
        decision="REJECT",
    )
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "REVIEW_NOT_ALLOWED"
    assert second.json()["error"]["details"]["attendance_status"] == "MANUAL_VERIFIED"

    view = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attendance",
        headers=ctx["faculty_headers"],
    )
    assert view.status_code == 200
    assert view.json()["counts"]["manual_verified"] == 1
    assert view.json()["counts"]["flagged"] == 0


def test_flagged_attendance_can_be_rejected(
    client: TestClient, admin, db
) -> None:
    ctx = build_checkin_context(client, admin)
    flagged = submit_gps_check_in(
        client,
        ctx,
        make_check_in_payload(ctx["session"]["id"], accuracy_m=35),
    )
    assert flagged.status_code == 202, flagged.text
    flagged_body = flagged.json()

    review = submit_review(
        client,
        ctx["faculty_headers"],
        flagged_body["attendance_id"],
        decision="REJECT",
        reason="Student was not present; location evidence is inconsistent.",
    )
    assert review.status_code == 200, review.text
    body = review.json()
    assert body["status"] == "REJECTED"
    assert body["method"] == "GPS"
    assert body["verified_by"] == ctx["faculty"]["id"]

    attendance = db.get(Attendance, uuid.UUID(body["attendance_id"]))
    assert attendance is not None
    assert attendance.status == AttendanceStatus.REJECTED
    assert attendance.method == AttendanceMethod.GPS
    assert attendance.attempt_id == uuid.UUID(flagged_body["attempt_id"])
    assert attendance.review_note.startswith("Student was not present")

    audit = db.scalar(
        select(AuditLog).where(AuditLog.action == "FLAGGED_ATTENDANCE_REJECTED")
    )
    assert audit is not None
    assert audit.details["previous_status"] == "FLAGGED_FOR_REVIEW"
    assert audit.details["decision"] == "REJECT"

    retry = submit_gps_check_in(
        client,
        ctx,
        make_check_in_payload(ctx["session"]["id"]),
    )
    assert retry.status_code == 409
    assert retry.json()["error"]["code"] == "DUPLICATE_ATTENDANCE"
    assert retry.json()["error"]["details"]["attendance_status"] == "REJECTED"

    view = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attendance",
        headers=ctx["faculty_headers"],
    )
    assert view.status_code == 200
    assert view.json()["counts"]["absent"] == 1
    assert view.json()["counts"]["flagged"] == 0
    student_row = next(
        row
        for row in view.json()["students"]
        if row["student_id"] == ctx["student"]["id"]
    )
    assert student_row["attendance_id"] == flagged_body["attendance_id"]


def test_review_access_and_non_flagged_rows(
    client: TestClient, admin, db
) -> None:
    ctx = build_checkin_context(client, admin)
    flagged = submit_gps_check_in(
        client,
        ctx,
        make_check_in_payload(ctx["session"]["id"], accuracy_m=35),
    )
    assert flagged.status_code == 202, flagged.text
    attendance_id = flagged.json()["attendance_id"]

    student_call = submit_review(
        client, ctx["student_headers"], attendance_id, decision="APPROVE"
    )
    assert student_call.status_code == 403
    assert student_call.json()["error"]["code"] == "AUTH_FORBIDDEN"

    other_faculty = create_faculty(
        client,
        ctx["admin_headers"],
        email="review.other.faculty@attendx.edu",
        employee_id="REV-OTHER-F1",
    )
    other_headers = login_headers(
        client, email=other_faculty["email"], password=FACULTY_PASSWORD
    )
    unassigned = submit_review(
        client, other_headers, attendance_id, decision="APPROVE"
    )
    assert unassigned.status_code == 403
    assert unassigned.json()["error"]["code"] == "AUTH_FORBIDDEN"

    blank = submit_review(
        client,
        ctx["faculty_headers"],
        attendance_id,
        decision="APPROVE",
        reason="   ",
    )
    assert blank.status_code == 422
    assert blank.json()["error"]["code"] == "VALIDATION_ERROR"

    second_student = create_student(
        client,
        ctx["admin_headers"],
        email="review.manual.student@attendx.edu",
        roll_number="REV-MAN-1",
    )
    enrolled = enrol(
        client, ctx["admin_headers"], ctx["course"]["id"], [second_student["id"]]
    )
    assert enrolled.status_code == 200, enrolled.text
    manual = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], second_student["id"]),
    )
    assert manual.status_code == 201, manual.text
    manual_review = submit_review(
        client,
        ctx["faculty_headers"],
        manual.json()["attendance_id"],
        decision="APPROVE",
    )
    assert manual_review.status_code == 409
    assert manual_review.json()["error"]["code"] == "REVIEW_NOT_ALLOWED"
    assert (
        manual_review.json()["error"]["details"]["attendance_status"]
        == "MANUAL_VERIFIED"
    )

    admin_call = submit_review(
        client,
        ctx["admin_headers"],
        attendance_id,
        decision="APPROVE",
        reason="Administrator reviewed the flagged record.",
    )
    assert admin_call.status_code == 200, admin_call.text
    assert admin_call.json()["status"] == "MANUAL_VERIFIED"
    assert admin_call.json()["verified_by"] == str(admin.id)

    missing = submit_review(
        client,
        ctx["admin_headers"],
        str(uuid.uuid4()),
        decision="APPROVE",
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"


def test_manual_override_threshold_audit(client: TestClient, admin, db) -> None:
    ctx = build_checkin_context(client, admin)
    extra_students = [
        create_student(
            client,
            ctx["admin_headers"],
            email=f"manual.override{i}@attendx.edu",
            roll_number=f"MAN-OVR-{i}",
            full_name=f"Override Student {i}",
        )
        for i in range(1, 5)
    ]
    student_ids = [ctx["student"]["id"], *[item["id"] for item in extra_students]]
    enrolled = enrol(client, ctx["admin_headers"], ctx["course"]["id"], student_ids)
    assert enrolled.status_code == 200, enrolled.text

    first = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], student_ids[0]),
    )
    assert first.status_code == 201, first.text
    assert (
        db.scalar(
            select(func.count())
            .select_from(AuditLog)
            .where(AuditLog.action == "MANUAL_OVERRIDE_THRESHOLD_EXCEEDED")
        )
        == 0
    )

    second = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], student_ids[1]),
    )
    assert second.status_code == 201, second.text
    warnings = db.scalars(
        select(AuditLog).where(
            AuditLog.action == "MANUAL_OVERRIDE_THRESHOLD_EXCEEDED"
        )
    ).all()
    assert len(warnings) == 1
    assert warnings[0].entity_id == uuid.UUID(ctx["session"]["id"])
    assert warnings[0].details == {
        "manual_count": 2,
        "enrolled": 5,
        "manual_ratio": 0.4,
        "threshold": 0.2,
    }
