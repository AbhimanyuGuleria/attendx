from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.models.session import Session as AttendanceSession
from tests.test_checkin import build_context, check_in_payload, submit_check_in
from tests.test_classes import (
    STUDENT_PASSWORD,
    create_student,
    enrol,
    login_headers,
)
from tests.test_manual_attendance import manual_payload, submit_manual
from tests.test_sessions import action


def test_student_summary_and_reports(client: TestClient, admin, db) -> None:
    ctx = build_context(client, admin)
    risky_student = create_student(
        client,
        ctx["admin_headers"],
        email="reports.risky.student@attendx.edu",
        roll_number="REP-RISK-2",
        full_name='=HYPERLINK("https://example.invalid")',
    )
    enrolled = enrol(
        client, ctx["admin_headers"], ctx["course"]["id"], [risky_student["id"]]
    )
    assert enrolled.status_code == 200, enrolled.text

    gps = submit_check_in(client, ctx, check_in_payload(ctx["session"]["id"]))
    assert gps.status_code == 201, gps.text
    manual = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], risky_student["id"]),
    )
    assert manual.status_code == 201, manual.text

    before_close = client.get(
        "/api/v1/attendance/me/summary", headers=ctx["student_headers"]
    )
    assert before_close.status_code == 200, before_close.text
    assert before_close.json()["overall"]["total_sessions"] == 0

    session = db.get(AttendanceSession, uuid.UUID(ctx["session"]["id"]))
    assert session is not None
    session.ends_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()

    expired_open = client.get(
        "/api/v1/attendance/me/summary", headers=ctx["student_headers"]
    )
    assert expired_open.status_code == 200, expired_open.text
    assert expired_open.json()["overall"] == {
        "total_sessions": 1,
        "present": 1,
        "absent": 0,
        "percentage": 100.0,
    }
    assert expired_open.json()["subjects"][0]["class_code"] == ctx["course"]["code"]

    closed = action(client, ctx["faculty_headers"], ctx["session"]["id"], "close")
    assert closed.status_code == 200, closed.text

    class_report = client.get(
        f"/api/v1/reports/class/{ctx['course']['id']}",
        headers=ctx["faculty_headers"],
    )
    assert class_report.status_code == 200, class_report.text
    report = class_report.json()
    assert report["total_sessions"] == 1
    by_student = {row["student_id"]: row for row in report["students"]}
    assert by_student[ctx["student"]["id"]]["present"] == 1
    assert by_student[ctx["student"]["id"]]["percentage"] == 100.0
    assert by_student[risky_student["id"]]["present"] == 1

    student_forbidden = client.get(
        f"/api/v1/reports/class/{ctx['course']['id']}",
        headers=ctx["student_headers"],
    )
    assert student_forbidden.status_code == 403

    student_report = client.get(
        f"/api/v1/reports/student/{ctx['student']['id']}",
        headers=ctx["faculty_headers"],
    )
    assert student_report.status_code == 200, student_report.text
    assert student_report.json()["overall"]["present"] == 1

    other_headers = login_headers(
        client,
        email=risky_student["email"],
        password=STUDENT_PASSWORD,
    )
    other_student_report = client.get(
        f"/api/v1/reports/student/{ctx['student']['id']}",
        headers=other_headers,
    )
    assert other_student_report.status_code == 403

    class_csv = client.get(
        f"/api/v1/reports/class/{ctx['course']['id']}/csv",
        headers=ctx["faculty_headers"],
    )
    assert class_csv.status_code == 200, class_csv.text
    assert class_csv.headers["content-type"].startswith("text/csv")
    assert "attachment" in class_csv.headers["content-disposition"]
    assert "REP-RISK-2" in class_csv.text
    assert "\"'=HYPERLINK" in class_csv.text

    session_csv = client.get(
        f"/api/v1/reports/session/{ctx['session']['id']}/csv",
        headers=ctx["admin_headers"],
    )
    assert session_csv.status_code == 200, session_csv.text
    assert gps.json()["attendance_id"] in session_csv.text
    assert manual.json()["attendance_id"] in session_csv.text

    attendance_csv = client.get(
        "/api/v1/reports/attendance.csv", headers=ctx["admin_headers"]
    )
    assert attendance_csv.status_code == 200, attendance_csv.text
    assert gps.json()["attendance_id"] in attendance_csv.text

    faculty_csv_forbidden = client.get(
        "/api/v1/reports/attendance.csv", headers=ctx["faculty_headers"]
    )
    assert faculty_csv_forbidden.status_code == 403


def test_admin_overview_suspicious_and_audit_logs(client: TestClient, admin) -> None:
    ctx = build_context(client, admin)

    accepted = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"])
    )
    assert accepted.status_code == 201, accepted.text

    second_student = create_student(
        client,
        ctx["admin_headers"],
        email="reports.flagged.student@attendx.edu",
        roll_number="REP-FLAG-3",
    )
    enrol(
        client, ctx["admin_headers"], ctx["course"]["id"], [second_student["id"]]
    )
    second_login = client.post(
        "/api/v1/auth/login",
        json={
            "email": second_student["email"],
            "password": STUDENT_PASSWORD,
            "device": {
                "installation_id": "8b3d2e17-6f5a-4c9d-8b7a-1e2f3a4b5c6d",
                "platform": "ANDROID",
                "manufacturer": "Google",
                "model": "Pixel 7",
                "os_version": "Android 15",
                "app_version": "0.1.0",
            },
        },
    )
    assert second_login.status_code == 200, second_login.text
    flagged = client.post(
        "/api/v1/attendance/check-in",
        headers={
            "Authorization": f"Bearer {second_login.json()['access_token']}",
            "X-Installation-Id": "8b3d2e17-6f5a-4c9d-8b7a-1e2f3a4b5c6d",
        },
        json=check_in_payload(ctx["session"]["id"], accuracy_m=35),
    )
    assert flagged.status_code == 202, flagged.text

    outside = submit_check_in(
        client,
        ctx,
        check_in_payload(
            ctx["session"]["id"],
            latitude=12.972598,
            request_id=uuid.uuid4(),
        ),
        headers=ctx["student_headers"],
    )
    # The first student already has attendance, so the duplicate guard wins.
    # The suspicious list is therefore expected to contain the flagged attempt.
    assert outside.status_code == 409, outside.text

    overview = client.get("/api/v1/admin/overview", headers=ctx["admin_headers"])
    assert overview.status_code == 200, overview.text
    body = overview.json()
    assert body["attempts"]["accepted"] == 1
    assert body["attempts"]["flagged"] == 1
    assert body["attempts"]["suspicious"] >= 1
    assert body["attendance"]["gps_verified"] == 1
    assert body["attendance"]["flagged"] == 1
    assert body["sessions"]["open"] == 1

    suspicious = client.get(
        "/api/v1/admin/suspicious-attempts",
        headers=ctx["admin_headers"],
        params={"decision": "FLAGGED"},
    )
    assert suspicious.status_code == 200, suspicious.text
    suspicious_body = suspicious.json()
    assert suspicious_body["total"] == 1
    assert suspicious_body["items"][0]["attempt_id"] == flagged.json()["attempt_id"]
    assert suspicious_body["items"][0]["session_id"] == ctx["session"]["id"]

    faculty_suspicious = client.get(
        "/api/v1/admin/suspicious-attempts", headers=ctx["faculty_headers"]
    )
    assert faculty_suspicious.status_code == 403

    audits = client.get(
        "/api/v1/audit-logs",
        headers=ctx["admin_headers"],
        params={"action": "GPS_CHECK_IN_ACCEPTED"},
    )
    assert audits.status_code == 200, audits.text
    audit_body = audits.json()
    assert audit_body["total"] == 1
    audit_item = audit_body["items"][0]
    assert audit_item["actor"]["id"] == ctx["student"]["id"]

    audit_detail = client.get(
        f"/api/v1/audit-logs/{audit_item['id']}", headers=ctx["admin_headers"]
    )
    assert audit_detail.status_code == 200, audit_detail.text
    assert audit_detail.json()["id"] == audit_item["id"]

    invalid_range = client.get(
        "/api/v1/audit-logs",
        headers=ctx["admin_headers"],
        params={"from_date": "2026-01-02", "to_date": "2026-01-01"},
    )
    assert invalid_range.status_code == 422
    assert invalid_range.json()["error"]["code"] == "VALIDATION_ERROR"

    faculty_audit = client.get("/api/v1/audit-logs", headers=ctx["faculty_headers"])
    assert faculty_audit.status_code == 403
