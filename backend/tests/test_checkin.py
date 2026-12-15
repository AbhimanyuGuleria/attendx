from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models.attendance import Attendance, AttendanceAttempt
from app.models.audit import AuditLog
from app.models.enums import (
    AttemptDecision,
    AttendanceMethod,
    AttendanceStatus,
)
from app.services.attendance import evaluate_location
from tests.conftest import admin_headers, bearer, login
from tests.test_classes import (
    FACULTY_PASSWORD,
    STUDENT_PASSWORD,
    create_class,
    create_faculty,
    create_geofence,
    create_student,
    enrol,
    login_headers,
)
from tests.test_sessions import action, create_session_ok

CENTER_LAT = 12.971598
CENTER_LON = 77.594562
INSTALLATION_ID = "5b0e2e8c-1a2a-4a3b-9f2e-0a1b2c3d4e5f"
OTHER_INSTALLATION_ID = "7c1f3a9d-2b3c-4d5e-8f90-1a2b3c4d5e6f"


def utc_now() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def check_in_payload(
    session_id: str,
    *,
    latitude: float = CENTER_LAT,
    longitude: float = CENTER_LON,
    accuracy_m: float = 10.0,
    location_timestamp: datetime | None = None,
    request_id: uuid.UUID | None = None,
    mock_location: bool = False,
    mock_app_op_enabled: bool = False,
    developer_options_enabled: bool = False,
) -> dict:
    return {
        "request_id": str(request_id or uuid.uuid4()),
        "session_id": session_id,
        "latitude": latitude,
        "longitude": longitude,
        "accuracy_m": accuracy_m,
        "location_timestamp": iso(location_timestamp or utc_now()),
        "location_provider": "fused",
        "mock_location": mock_location,
        "mock_app_op_enabled": mock_app_op_enabled,
        "developer_options_enabled": developer_options_enabled,
        "app_version": "0.1.0",
        "platform": "ANDROID",
    }


def build_context(
    client: TestClient,
    admin,
    *,
    radius_m: int = 30,
    code: str = "CHK101-A",
    faculty_email: str = "checkin.faculty@attendx.edu",
    employee_id: str = "CHK-F1",
    student_email: str = "checkin.student@attendx.edu",
    roll_number: str = "CHK-STU-1",
    student_full_name: str = "Check In Student",
    installation_id: str = INSTALLATION_ID,
) -> dict:
    headers = admin_headers(client, admin)
    faculty = create_faculty(
        client,
        headers,
        email=faculty_email,
        employee_id=employee_id,
    )
    geofence = create_geofence(
        client,
        headers,
        latitude=CENTER_LAT,
        longitude=CENTER_LON,
        radius_m=radius_m,
    )
    course_response = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code=code,
    )
    assert course_response.status_code == 201, course_response.text
    course = course_response.json()

    student = create_student(
        client,
        headers,
        email=student_email,
        roll_number=roll_number,
        full_name=student_full_name,
    )
    enrolled = enrol(client, headers, course["id"], [student["id"]])
    assert enrolled.status_code == 200, enrolled.text

    faculty_headers = login_headers(
        client, email=faculty_email, password=FACULTY_PASSWORD
    )
    current = utc_now()
    session = create_session_ok(
        client,
        faculty_headers,
        course["id"],
        current - timedelta(minutes=5),
        current + timedelta(minutes=10),
        title="Check-in session",
    )
    opened = action(client, faculty_headers, session["id"], "open")
    assert opened.status_code == 200, opened.text

    login_response = login(
        client,
        email=student_email,
        password=STUDENT_PASSWORD,
        installation_id=installation_id,
    )
    assert login_response.status_code == 200, login_response.text
    login_body = login_response.json()

    return {
        "admin_headers": headers,
        "faculty": faculty,
        "faculty_headers": faculty_headers,
        "geofence": geofence,
        "course": course,
        "student": student,
        "session": session,
        "installation_id": installation_id,
        "device_id": login_body["device"]["id"],
        "student_headers": bearer(login_body["access_token"]),
    }


def submit_check_in(
    client: TestClient,
    ctx: dict,
    payload: dict,
    *,
    installation_id: str | None = None,
    headers: dict[str, str] | None = None,
):
    return client.post(
        "/api/v1/attendance/check-in",
        headers={
            **(headers or ctx["student_headers"]),
            "X-Installation-Id": installation_id or ctx["installation_id"],
        },
        json=payload,
    )


def test_accepted_check_in_persists_attempt_and_attendance(
    client: TestClient, admin, db
) -> None:
    ctx = build_context(client, admin)
    response = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"])
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "GPS_VERIFIED"
    assert body["method"] == "GPS"
    assert body["distance_m"] < 1
    assert body["accuracy_m"] == 10
    assert body["reasons"] == []
    assert body["idempotent_replay"] is False

    attempt = db.get(AttendanceAttempt, uuid.UUID(body["attempt_id"]))
    assert attempt is not None
    assert attempt.decision == AttemptDecision.ACCEPTED
    assert attempt.risk_score == 0
    assert attempt.distance_m is not None
    assert attempt.distance_m < 1
    assert attempt.signals["distance_source"] == "haversine"
    assert attempt.signals["provider"] == "fused"
    assert attempt.signals["rules"] == []

    attendance = db.get(Attendance, uuid.UUID(body["attendance_id"]))
    assert attendance is not None
    assert attendance.status == AttendanceStatus.GPS_VERIFIED
    assert attendance.method == AttendanceMethod.GPS
    assert attendance.attempt_id == attempt.id

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "GPS_CHECK_IN_ACCEPTED")
    ).all()
    assert len(audit) == 1
    assert audit[0].entity_id == attempt.id


def test_check_in_idempotency_and_request_id_reuse(
    client: TestClient, admin, db
) -> None:
    ctx = build_context(client, admin)
    request_id = uuid.uuid4()
    payload = check_in_payload(ctx["session"]["id"], request_id=request_id)

    first = submit_check_in(client, ctx, payload)
    assert first.status_code == 201, first.text

    replay = submit_check_in(client, ctx, payload)
    assert replay.status_code == 201, replay.text
    replay_body = replay.json()
    assert replay_body["idempotent_replay"] is True
    assert replay_body["attempt_id"] == first.json()["attempt_id"]
    assert replay_body["attendance_id"] == first.json()["attendance_id"]

    different = check_in_payload(
        ctx["session"]["id"], request_id=request_id, accuracy_m=11
    )
    conflict = submit_check_in(client, ctx, different)
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"

    attempts = db.scalar(select(func.count()).select_from(AttendanceAttempt))
    assert attempts == 1


def test_request_id_is_global_across_sessions(
    client: TestClient, admin, db
) -> None:
    ctx = build_context(client, admin)
    second_class_response = create_class(
        client,
        ctx["admin_headers"],
        faculty_id=ctx["faculty"]["id"],
        geofence_id=ctx["geofence"]["id"],
        code="CHK102-A",
        name="Second check-in class",
    )
    assert second_class_response.status_code == 201, second_class_response.text
    second_class = second_class_response.json()
    enrolled = enrol(
        client,
        ctx["admin_headers"],
        second_class["id"],
        [ctx["student"]["id"]],
    )
    assert enrolled.status_code == 200, enrolled.text

    current = utc_now()
    second_session = create_session_ok(
        client,
        ctx["faculty_headers"],
        second_class["id"],
        current - timedelta(minutes=5),
        current + timedelta(minutes=10),
        title="Second check-in session",
    )
    opened = action(
        client, ctx["faculty_headers"], second_session["id"], "open"
    )
    assert opened.status_code == 200, opened.text

    request_id = uuid.uuid4()
    first = submit_check_in(
        client,
        ctx,
        check_in_payload(ctx["session"]["id"], request_id=request_id),
    )
    assert first.status_code == 201, first.text

    reused = submit_check_in(
        client,
        ctx,
        check_in_payload(second_session["id"], request_id=request_id),
    )
    assert reused.status_code == 409, reused.text
    assert reused.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"
    assert db.scalar(select(func.count()).select_from(AttendanceAttempt)) == 1


def test_outside_geofence_rejects_but_allows_retry(
    client: TestClient, admin, db
) -> None:
    ctx = build_context(client, admin)
    outside = check_in_payload(
        ctx["session"]["id"], latitude=CENTER_LAT + 0.01
    )
    response = submit_check_in(client, ctx, outside)
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "OUTSIDE_GEOFENCE"
    assert "OUTSIDE_GEOFENCE" in error["details"]["reasons"]
    assert error["details"]["distance_m"] > 30
    assert error["details"]["attempt_id"]

    assert db.scalar(select(func.count()).select_from(Attendance)) == 0

    retry = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"])
    )
    assert retry.status_code == 201, retry.text
    assert db.scalar(select(func.count()).select_from(AttendanceAttempt)) == 2
    assert db.scalar(select(func.count()).select_from(Attendance)) == 1


def test_hard_location_rules_create_rejected_attempts(
    client: TestClient, admin, db
) -> None:
    ctx = build_context(client, admin)
    session_id = ctx["session"]["id"]
    now = utc_now()
    cases = [
        (
            check_in_payload(
                session_id, location_timestamp=now - timedelta(seconds=180)
            ),
            "STALE_LOCATION",
        ),
        (
            check_in_payload(
                session_id, location_timestamp=now + timedelta(seconds=10)
            ),
            "FUTURE_LOCATION",
        ),
        (check_in_payload(session_id, accuracy_m=60), "POOR_GPS_ACCURACY"),
        (check_in_payload(session_id, mock_location=True), "MOCK_LOCATION_DETECTED"),
    ]

    for payload, code in cases:
        response = submit_check_in(client, ctx, payload)
        assert response.status_code == 422, response.text
        error = response.json()["error"]
        assert error["code"] == code
        assert code in error["details"]["reasons"]
        assert error["details"]["attempt_id"]

    assert db.scalar(select(func.count()).select_from(Attendance)) == 0
    assert db.scalar(select(func.count()).select_from(AttendanceAttempt)) == 4

    accepted = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"])
    )
    assert accepted.status_code == 201, accepted.text
    assert db.scalar(select(func.count()).select_from(AttendanceAttempt)) == 5


def test_poor_accuracy_flags_for_review_and_blocks_duplicates(
    client: TestClient, admin, db
) -> None:
    ctx = build_context(client, admin)
    response = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"], accuracy_m=35)
    )
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["status"] == "FLAGGED_FOR_REVIEW"
    assert set(body["reasons"]) == {
        "POOR_GPS_ACCURACY",
        "BOUNDARY_UNCERTAINTY",
    }
    assert body["idempotent_replay"] is False

    attempt = db.get(AttendanceAttempt, uuid.UUID(body["attempt_id"]))
    assert attempt is not None
    assert attempt.decision == AttemptDecision.FLAGGED
    assert attempt.risk_score == 45

    duplicate = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"])
    )
    assert duplicate.status_code == 409, duplicate.text
    error = duplicate.json()["error"]
    assert error["code"] == "DUPLICATE_ATTENDANCE"
    assert error["details"]["attendance_id"] == body["attendance_id"]
    assert error["details"]["attendance_status"] == "FLAGGED_FOR_REVIEW"

    assert db.scalar(select(func.count()).select_from(AttendanceAttempt)) == 2
    assert db.scalar(select(func.count()).select_from(Attendance)) == 1


def test_boundary_uncertainty_flags_for_review(
    client: TestClient, admin
) -> None:
    ctx = build_context(client, admin)
    response = submit_check_in(
        client,
        ctx,
        check_in_payload(
            ctx["session"]["id"],
            latitude=CENTER_LAT + 0.00032,
            accuracy_m=20,
        ),
    )
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["status"] == "FLAGGED_FOR_REVIEW"
    assert body["reasons"] == ["BOUNDARY_UNCERTAINTY"]


def test_soft_device_signals_flag_for_review(client: TestClient, admin) -> None:
    ctx = build_context(client, admin)
    response = submit_check_in(
        client,
        ctx,
        check_in_payload(
            ctx["session"]["id"],
            mock_app_op_enabled=True,
            developer_options_enabled=True,
        ),
    )
    assert response.status_code == 202, response.text
    assert set(response.json()["reasons"]) == {
        "MOCK_APP_OP_ENABLED",
        "DEVELOPER_OPTIONS_ENABLED",
    }


def test_impossible_movement_across_open_sessions(
    client: TestClient, admin, db
) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(
        client,
        headers,
        email="checkin.movement.faculty@attendx.edu",
        employee_id="CHK-MOVE-F1",
    )
    student = create_student(
        client,
        headers,
        email="checkin.movement.student@attendx.edu",
        roll_number="CHK-MOVE-1",
    )
    faculty_headers = login_headers(
        client, email=faculty["email"], password=FACULTY_PASSWORD
    )

    geofence_a = create_geofence(
        client,
        headers,
        name="Movement A",
        latitude=CENTER_LAT,
        longitude=CENTER_LON,
    )
    geofence_b = create_geofence(
        client,
        headers,
        name="Movement B",
        latitude=CENTER_LAT + 0.02,
        longitude=CENTER_LON,
    )
    class_a_response = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence_a["id"],
        code="CHK201-A",
        name="Movement A",
    )
    class_b_response = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence_b["id"],
        code="CHK202-A",
        name="Movement B",
    )
    assert class_a_response.status_code == 201, class_a_response.text
    assert class_b_response.status_code == 201, class_b_response.text
    class_a = class_a_response.json()
    class_b = class_b_response.json()

    for course in (class_a, class_b):
        enrolled = enrol(client, headers, course["id"], [student["id"]])
        assert enrolled.status_code == 200, enrolled.text

    current = utc_now()
    session_a = create_session_ok(
        client,
        faculty_headers,
        class_a["id"],
        current - timedelta(minutes=5),
        current + timedelta(minutes=10),
        title="Movement A",
    )
    session_b = create_session_ok(
        client,
        faculty_headers,
        class_b["id"],
        current - timedelta(minutes=5),
        current + timedelta(minutes=10),
        title="Movement B",
    )
    assert action(client, faculty_headers, session_a["id"], "open").status_code == 200
    assert action(client, faculty_headers, session_b["id"], "open").status_code == 200

    login_response = login(
        client,
        email=student["email"],
        password=STUDENT_PASSWORD,
        installation_id="9d2e4b6f-3c4d-5e6f-7a8b-9c0d1e2f3a4b",
    )
    assert login_response.status_code == 200, login_response.text
    student_headers = bearer(login_response.json()["access_token"])
    ctx = {
        "student_headers": student_headers,
        "installation_id": "9d2e4b6f-3c4d-5e6f-7a8b-9c0d1e2f3a4b",
    }

    first_time = utc_now()
    first = submit_check_in(
        client,
        ctx,
        check_in_payload(session_a["id"], location_timestamp=first_time),
    )
    assert first.status_code == 201, first.text

    second = submit_check_in(
        client,
        ctx,
        check_in_payload(
            session_b["id"],
            latitude=CENTER_LAT + 0.02,
            location_timestamp=first_time + timedelta(seconds=1),
        ),
    )
    assert second.status_code == 202, second.text
    assert second.json()["reasons"] == ["IMPOSSIBLE_MOVEMENT"]

    attempt = db.get(AttendanceAttempt, uuid.UUID(second.json()["attempt_id"]))
    assert attempt is not None
    assert attempt.signals["speed_mps"] is not None
    assert attempt.signals["speed_mps"] > 55


def test_check_in_requires_matching_active_device(
    client: TestClient, admin
) -> None:
    ctx = build_context(client, admin)
    payload = check_in_payload(ctx["session"]["id"])

    missing = client.post(
        "/api/v1/attendance/check-in",
        headers=ctx["student_headers"],
        json=payload,
    )
    assert missing.status_code == 403
    assert missing.json()["error"]["code"] == "DEVICE_NOT_BOUND"

    wrong = submit_check_in(
        client,
        ctx,
        payload,
        installation_id=str(uuid.uuid4()),
    )
    assert wrong.status_code == 403
    assert wrong.json()["error"]["code"] == "DEVICE_NOT_BOUND"

    web_login = login(
        client,
        email=ctx["student"]["email"],
        password=STUDENT_PASSWORD,
    )
    assert web_login.status_code == 200, web_login.text
    unbound_headers = bearer(web_login.json()["access_token"])
    unbound = submit_check_in(
        client,
        ctx,
        payload,
        headers=unbound_headers,
    )
    assert unbound.status_code == 403
    assert unbound.json()["error"]["code"] == "DEVICE_NOT_BOUND"

    revoke = client.post(
        f"/api/v1/devices/{ctx['device_id']}/revoke",
        headers=ctx["admin_headers"],
    )
    assert revoke.status_code == 200, revoke.text
    revoked = submit_check_in(client, ctx, payload)
    assert revoked.status_code == 403
    assert revoked.json()["error"]["code"] == "DEVICE_REVOKED"


def test_check_in_business_access_rules(client: TestClient, admin, db) -> None:
    ctx = build_context(client, admin)
    payload = check_in_payload(ctx["session"]["id"])

    faculty_attempt = client.post(
        "/api/v1/attendance/check-in",
        headers=ctx["faculty_headers"],
        json=payload,
    )
    assert faculty_attempt.status_code == 403
    assert faculty_attempt.json()["error"]["code"] == "AUTH_FORBIDDEN"

    admin_attempt = client.post(
        "/api/v1/attendance/check-in",
        headers=ctx["admin_headers"],
        json=payload,
    )
    assert admin_attempt.status_code == 403
    assert admin_attempt.json()["error"]["code"] == "AUTH_FORBIDDEN"

    other_class_response = create_class(
        client,
        ctx["admin_headers"],
        faculty_id=ctx["faculty"]["id"],
        geofence_id=ctx["geofence"]["id"],
        code="CHK301-A",
        name="Not enrolled",
    )
    assert other_class_response.status_code == 201
    other_session = create_session_ok(
        client,
        ctx["faculty_headers"],
        other_class_response.json()["id"],
        utc_now() - timedelta(minutes=5),
        utc_now() + timedelta(minutes=10),
        title="Not enrolled",
    )
    assert (
        action(client, ctx["faculty_headers"], other_session["id"], "open").status_code
        == 200
    )

    not_enrolled = client.post(
        "/api/v1/attendance/check-in",
        headers={
            **ctx["student_headers"],
            "X-Installation-Id": ctx["installation_id"],
        },
        json=check_in_payload(other_session["id"]),
    )
    assert not_enrolled.status_code == 403
    assert not_enrolled.json()["error"]["code"] == "NOT_ENROLLED"

    missing = client.post(
        "/api/v1/attendance/check-in",
        headers={
            **ctx["student_headers"],
            "X-Installation-Id": ctx["installation_id"],
        },
        json=check_in_payload(str(uuid.uuid4())),
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"

    assert db.scalar(select(func.count()).select_from(AttendanceAttempt)) == 0


def test_check_in_rejects_client_supplied_trust_fields(
    client: TestClient, admin
) -> None:
    ctx = build_context(client, admin)
    payload = {
        **check_in_payload(ctx["session"]["id"]),
        "distance_m": 0,
        "status": "GPS_VERIFIED",
    }
    response = client.post(
        "/api/v1/attendance/check-in",
        headers={
            **ctx["student_headers"],
            "X-Installation-Id": ctx["installation_id"],
        },
        json=payload,
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_session_attendance_and_attempts_for_faculty(
    client: TestClient, admin
) -> None:
    ctx = build_context(client, admin)
    accepted_payload = check_in_payload(ctx["session"]["id"])
    accepted = submit_check_in(client, ctx, accepted_payload)
    assert accepted.status_code == 201, accepted.text

    second_student = create_student(
        client,
        ctx["admin_headers"],
        email="checkin.second@attendx.edu",
        roll_number="CHK-STU-2",
        full_name="Second Student",
    )
    enrolled = enrol(
        client, ctx["admin_headers"], ctx["course"]["id"], [second_student["id"]]
    )
    assert enrolled.status_code == 200, enrolled.text
    second_login = login(
        client,
        email=second_student["email"],
        password=STUDENT_PASSWORD,
        installation_id=OTHER_INSTALLATION_ID,
    )
    assert second_login.status_code == 200, second_login.text
    second_headers = bearer(second_login.json()["access_token"])

    rejected = client.post(
        "/api/v1/attendance/check-in",
        headers={
            **second_headers,
            "X-Installation-Id": OTHER_INSTALLATION_ID,
        },
        json=check_in_payload(
            ctx["session"]["id"], latitude=CENTER_LAT + 0.01
        ),
    )
    assert rejected.status_code == 422, rejected.text

    attendance_response = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attendance",
        headers=ctx["faculty_headers"],
    )
    assert attendance_response.status_code == 200, attendance_response.text
    attendance_body = attendance_response.json()
    assert attendance_body["session"]["id"] == ctx["session"]["id"]
    assert attendance_body["counts"] == {
        "enrolled": 2,
        "gps_verified": 1,
        "manual_verified": 0,
        "flagged": 0,
        "absent": 1,
    }
    statuses = {
        item["student_id"]: item["attendance_status"]
        for item in attendance_body["students"]
    }
    assert statuses[ctx["student"]["id"]] == "GPS_VERIFIED"
    assert statuses[second_student["id"]] is None

    admin_view = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attendance",
        headers=ctx["admin_headers"],
    )
    assert admin_view.status_code == 200

    student_view = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attendance",
        headers=ctx["student_headers"],
    )
    assert student_view.status_code == 403

    attempts_response = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attempts",
        headers=ctx["faculty_headers"],
    )
    assert attempts_response.status_code == 200, attempts_response.text
    attempts_body = attempts_response.json()
    assert attempts_body["total"] == 2
    assert [item["decision"] for item in attempts_body["items"]] == [
        "REJECTED",
        "ACCEPTED",
    ]
    rejected_item = attempts_body["items"][0]
    assert rejected_item["student"]["id"] == second_student["id"]
    assert rejected_item["reasons"] == ["OUTSIDE_GEOFENCE"]
    assert rejected_item["distance_m"] > 30

    rejected_only = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attempts?decision=REJECTED",
        headers=ctx["faculty_headers"],
    )
    assert rejected_only.status_code == 200
    assert rejected_only.json()["total"] == 1

    other_faculty = create_faculty(
        client,
        ctx["admin_headers"],
        email="checkin.other@attendx.edu",
        employee_id="CHK-OTHER-F",
    )
    other_headers = login_headers(
        client, email=other_faculty["email"], password=FACULTY_PASSWORD
    )
    forbidden = client.get(
        f"/api/v1/sessions/{ctx['session']['id']}/attempts",
        headers=other_headers,
    )
    assert forbidden.status_code == 403

    missing = client.get(
        f"/api/v1/sessions/{uuid.uuid4()}/attendance",
        headers=ctx["faculty_headers"],
    )
    assert missing.status_code == 404


def test_evaluate_location_thresholds() -> None:
    accepted = evaluate_location(
        accuracy_m=10,
        distance_m=5,
        radius_m=30,
        location_age_s=5,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert accepted.decision == AttemptDecision.ACCEPTED
    assert accepted.reasons == []
    assert accepted.risk_score == 0

    boundary = evaluate_location(
        accuracy_m=10,
        distance_m=35,
        radius_m=30,
        location_age_s=5,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert boundary.decision == AttemptDecision.FLAGGED
    assert boundary.reasons == ["BOUNDARY_UNCERTAINTY"]
    assert boundary.risk_score == 25

    inside_uncertain = evaluate_location(
        accuracy_m=10,
        distance_m=25,
        radius_m=30,
        location_age_s=5,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert inside_uncertain.decision == AttemptDecision.FLAGGED
    assert inside_uncertain.reasons == ["BOUNDARY_UNCERTAINTY"]

    outside = evaluate_location(
        accuracy_m=10,
        distance_m=45,
        radius_m=30,
        location_age_s=5,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert outside.decision == AttemptDecision.REJECTED
    assert outside.reasons == ["OUTSIDE_GEOFENCE"]
    assert outside.risk_score == 50

    soft_accuracy = evaluate_location(
        accuracy_m=35,
        distance_m=5,
        radius_m=30,
        location_age_s=5,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert soft_accuracy.decision == AttemptDecision.FLAGGED
    assert set(soft_accuracy.reasons) == {
        "POOR_GPS_ACCURACY",
        "BOUNDARY_UNCERTAINTY",
    }
    assert soft_accuracy.risk_score == 45

    hard_accuracy = evaluate_location(
        accuracy_m=60,
        distance_m=5,
        radius_m=30,
        location_age_s=5,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert hard_accuracy.decision == AttemptDecision.REJECTED
    assert hard_accuracy.reasons == ["POOR_GPS_ACCURACY"]

    stale = evaluate_location(
        accuracy_m=10,
        distance_m=5,
        radius_m=30,
        location_age_s=180,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert stale.decision == AttemptDecision.REJECTED
    assert stale.reasons == ["STALE_LOCATION"]

    future = evaluate_location(
        accuracy_m=10,
        distance_m=5,
        radius_m=30,
        location_age_s=-10,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=1,
    )
    assert future.decision == AttemptDecision.REJECTED
    assert future.reasons == ["FUTURE_LOCATION"]

    mock = evaluate_location(
        accuracy_m=10,
        distance_m=5,
        radius_m=30,
        location_age_s=5,
        mock_location=True,
        mock_app_op_enabled=True,
        developer_options_enabled=True,
        movement_speed_mps=1,
    )
    assert mock.decision == AttemptDecision.REJECTED
    assert mock.reasons == [
        "MOCK_LOCATION_DETECTED",
        "MOCK_APP_OP_ENABLED",
        "DEVELOPER_OPTIONS_ENABLED",
    ]
    assert mock.risk_score == 85

    movement = evaluate_location(
        accuracy_m=10,
        distance_m=5,
        radius_m=30,
        location_age_s=5,
        mock_location=False,
        mock_app_op_enabled=False,
        developer_options_enabled=False,
        movement_speed_mps=100,
    )
    assert movement.decision == AttemptDecision.FLAGGED
    assert movement.reasons == ["IMPOSSIBLE_MOVEMENT"]
    assert movement.risk_score == 30
