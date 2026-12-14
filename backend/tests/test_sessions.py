from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models.attendance import Attendance
from app.models.audit import AuditLog
from app.models.enums import (
    AttendanceMethod,
    AttendanceStatus,
    ManualReasonCode,
    SessionStatus,
)
from app.models.session import Session as AttendanceSession
from tests.conftest import admin_headers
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


def base_now() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def build_course(
    client: TestClient,
    admin,
    *,
    faculty_email: str = "session.faculty@attendx.edu",
    employee_id: str = "SESS-F1",
    code: str = "SESS101-A",
    full_name: str = "Dr. Meera Rao",
) -> dict:
    headers = admin_headers(client, admin)
    faculty = create_faculty(
        client,
        headers,
        email=faculty_email,
        employee_id=employee_id,
        full_name=full_name,
    )
    geofence = create_geofence(client, headers)
    course_response = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code=code,
    )
    assert course_response.status_code == 201, course_response.text
    return {
        "admin_headers": headers,
        "faculty": faculty,
        "faculty_headers": login_headers(
            client, email=faculty_email, password=FACULTY_PASSWORD
        ),
        "geofence": geofence,
        "course": course_response.json(),
    }


def other_faculty_headers(
    client: TestClient,
    headers: dict[str, str],
    *,
    email: str = "session.other@attendx.edu",
    employee_id: str = "SESS-F2",
) -> dict[str, str]:
    faculty = create_faculty(
        client,
        headers,
        email=email,
        employee_id=employee_id,
        full_name="Dr. Other Faculty",
    )
    return login_headers(client, email=faculty["email"], password=FACULTY_PASSWORD)


def session_payload(
    class_id: str,
    starts_at: datetime,
    ends_at: datetime,
    *,
    title: str | None = "Week 1",
) -> dict:
    return {
        "class_id": class_id,
        "title": title,
        "starts_at": iso(starts_at),
        "ends_at": iso(ends_at),
    }


def create_session(
    client: TestClient,
    headers: dict[str, str],
    class_id: str,
    starts_at: datetime,
    ends_at: datetime,
    *,
    title: str | None = "Week 1",
):
    return client.post(
        "/api/v1/sessions",
        headers=headers,
        json=session_payload(class_id, starts_at, ends_at, title=title),
    )


def create_session_ok(
    client: TestClient,
    headers: dict[str, str],
    class_id: str,
    starts_at: datetime,
    ends_at: datetime,
    *,
    title: str | None = "Week 1",
) -> dict:
    response = create_session(client, headers, class_id, starts_at, ends_at, title=title)
    assert response.status_code == 201, response.text
    return response.json()


def action(client: TestClient, headers: dict[str, str], session_id: str, verb: str):
    return client.post(f"/api/v1/sessions/{session_id}/{verb}", headers=headers)


def test_faculty_creates_session_with_geofence_snapshot(
    client: TestClient, admin, db
) -> None:
    ctx = build_course(client, admin)
    now = base_now()
    starts = now + timedelta(hours=1)
    ends = starts + timedelta(minutes=15)

    response = create_session(
        client, ctx["faculty_headers"], ctx["course"]["id"], starts, ends
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["class"]["id"] == ctx["course"]["id"]
    assert body["class"]["code"] == "SESS101-A"
    assert body["faculty"]["id"] == ctx["faculty"]["id"]
    assert body["faculty"]["full_name"] == "Dr. Meera Rao"
    assert body["status"] == "SCHEDULED"
    assert body["latitude"] == 12.971598
    assert body["longitude"] == 77.594562
    assert body["radius_m"] == 30
    assert body["opened_at"] is None
    assert body["closed_at"] is None
    assert body["cancelled_at"] is None

    stored = db.get(AttendanceSession, uuid.UUID(body["id"]))
    assert stored is not None
    assert stored.center_snapshot == "POINT(77.594562 12.971598)"
    assert stored.radius_m_snapshot == 30
    assert stored.geofence_id == uuid.UUID(ctx["geofence"]["id"])
    assert stored.faculty_id == uuid.UUID(ctx["faculty"]["id"])
    assert stored.created_by == uuid.UUID(ctx["faculty"]["id"])

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "SESSION_CREATED")
    ).all()
    assert len(audit) == 1
    assert audit[0].entity_id == uuid.UUID(body["id"])

    extra = client.post(
        "/api/v1/sessions",
        headers=ctx["faculty_headers"],
        json={
            **session_payload(
                ctx["course"]["id"], starts + timedelta(hours=2), ends + timedelta(hours=2)
            ),
            "geofence_id": ctx["geofence"]["id"],
        },
    )
    assert extra.status_code == 422
    assert extra.json()["error"]["code"] == "VALIDATION_ERROR"

    blank_title = create_session_ok(
        client,
        ctx["faculty_headers"],
        ctx["course"]["id"],
        starts + timedelta(hours=2),
        ends + timedelta(hours=2),
        title="   ",
    )
    assert blank_title["title"] is None


def test_session_create_validation_and_role_restrictions(
    client: TestClient, admin
) -> None:
    ctx = build_course(client, admin)
    now = base_now()
    starts = now + timedelta(hours=3)
    ends = starts + timedelta(minutes=15)

    invalid = create_session(client, ctx["faculty_headers"], ctx["course"]["id"], ends, starts)
    assert invalid.status_code == 422
    assert invalid.json()["error"]["code"] == "VALIDATION_ERROR"

    equal = create_session(client, ctx["faculty_headers"], ctx["course"]["id"], starts, starts)
    assert equal.status_code == 422

    missing = create_session(
        client, ctx["faculty_headers"], str(uuid.uuid4()), starts, ends
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"

    admin_response = create_session(client, ctx["admin_headers"], ctx["course"]["id"], starts, ends)
    assert admin_response.status_code == 403

    student = create_student(
        client,
        ctx["admin_headers"],
        email="session.student@attendx.edu",
        roll_number="SESS-STU-1",
    )
    student_headers = login_headers(
        client, email=student["email"], password=STUDENT_PASSWORD
    )
    student_response = create_session(
        client, student_headers, ctx["course"]["id"], starts, ends
    )
    assert student_response.status_code == 403


def test_only_assigned_faculty_and_active_references(client: TestClient, admin) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.owner@attendx.edu",
        employee_id="SESS-OWN",
        code="SESS201-A",
    )
    now = base_now()
    starts = now + timedelta(hours=4)
    ends = starts + timedelta(minutes=15)

    other_headers = other_faculty_headers(client, ctx["admin_headers"])
    forbidden = create_session(client, other_headers, ctx["course"]["id"], starts, ends)
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # A later deactivated geofence prevents new sessions even though the class exists.
    assert (
        client.post(
            f"/api/v1/geofences/{ctx['geofence']['id']}/deactivate",
            headers=ctx["admin_headers"],
        ).status_code
        == 200
    )
    inactive_geofence = create_session(
        client, ctx["faculty_headers"], ctx["course"]["id"], starts, ends
    )
    assert inactive_geofence.status_code == 422
    assert inactive_geofence.json()["error"]["code"] == "GEOFENCE_INVALID"

    # An inactive class prevents new sessions.
    ctx2 = build_course(
        client,
        admin,
        faculty_email="session.inactive@attendx.edu",
        employee_id="SESS-INACTIVE",
        code="SESS202-A",
    )
    assert (
        client.patch(
            f"/api/v1/classes/{ctx2['course']['id']}",
            headers=ctx2["admin_headers"],
            json={"is_active": False},
        ).status_code
        == 200
    )
    inactive_class = create_session(
        client, ctx2["faculty_headers"], ctx2["course"]["id"], starts, ends
    )
    assert inactive_class.status_code == 409
    assert inactive_class.json()["error"]["code"] == "CLASS_INACTIVE"


def test_session_overlap_adjacency_and_cancelled_window(
    client: TestClient, admin
) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.overlap@attendx.edu",
        employee_id="SESS-OVL",
        code="SESS301-A",
    )
    headers = ctx["faculty_headers"]
    course_id = ctx["course"]["id"]
    day = base_now() + timedelta(days=1)
    start = day.replace(hour=10, minute=0, second=0, microsecond=0)

    first = create_session_ok(
        client, headers, course_id, start, start + timedelta(minutes=15), title="First"
    )
    assert first["status"] == "SCHEDULED"

    for overlap_start, overlap_end in (
        (start + timedelta(minutes=10), start + timedelta(minutes=20)),
        (start + timedelta(minutes=5), start + timedelta(minutes=10)),
        (start - timedelta(minutes=5), start + timedelta(minutes=20)),
    ):
        response = create_session(
            client, headers, course_id, overlap_start, overlap_end, title="Overlap"
        )
        assert response.status_code == 409, response.text
        assert response.json()["error"]["code"] == "SESSION_OVERLAP"

    adjacent = create_session_ok(
        client,
        headers,
        course_id,
        start + timedelta(minutes=15),
        start + timedelta(minutes=30),
        title="Adjacent",
    )
    assert adjacent["status"] == "SCHEDULED"

    cancelled = action(client, headers, adjacent["id"], "cancel")
    assert cancelled.status_code == 200, cancelled.text

    reuse_cancelled = create_session_ok(
        client,
        headers,
        course_id,
        start + timedelta(minutes=20),
        start + timedelta(minutes=35),
        title="Reuse cancelled window",
    )
    assert reuse_cancelled["status"] == "SCHEDULED"

    # The same clock window is allowed for a different class.
    second_course = create_class(
        client,
        ctx["admin_headers"],
        faculty_id=ctx["faculty"]["id"],
        geofence_id=ctx["geofence"]["id"],
        code="SESS302-A",
        name="Other Lab",
    )
    assert second_course.status_code == 201, second_course.text
    other = create_session_ok(
        client,
        headers,
        second_course.json()["id"],
        start,
        start + timedelta(minutes=15),
        title="Other class",
    )
    assert other["status"] == "SCHEDULED"


def test_open_close_lifecycle_and_terminal_states(client: TestClient, admin, db) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.lifecycle@attendx.edu",
        employee_id="SESS-LIFE",
        code="SESS401-A",
    )
    headers = ctx["faculty_headers"]
    course_id = ctx["course"]["id"]
    now = base_now()

    session = create_session_ok(
        client,
        headers,
        course_id,
        now + timedelta(hours=1),
        now + timedelta(hours=1, minutes=15),
        title="Lifecycle",
    )
    opened = action(client, headers, session["id"], "open")
    assert opened.status_code == 200, opened.text
    assert opened.json()["status"] == "OPEN"
    assert opened.json()["opened_at"] is not None

    assert action(client, headers, session["id"], "open").status_code == 409

    other_headers = other_faculty_headers(
        client,
        ctx["admin_headers"],
        email="session.lifecycle.other@attendx.edu",
        employee_id="SESS-LIFE2",
    )
    assert action(client, other_headers, session["id"], "close").status_code == 403

    closed = action(client, headers, session["id"], "close")
    assert closed.status_code == 200, closed.text
    assert closed.json()["status"] == "CLOSED"
    assert closed.json()["closed_at"] is not None

    assert action(client, headers, session["id"], "open").status_code == 409
    assert action(client, headers, session["id"], "close").status_code == 409
    assert action(client, headers, session["id"], "cancel").status_code == 409

    ended = create_session_ok(
        client,
        headers,
        course_id,
        now - timedelta(minutes=30),
        now - timedelta(minutes=10),
        title="Already ended",
    )
    late_open = action(client, headers, ended["id"], "open")
    assert late_open.status_code == 409
    assert late_open.json()["error"]["code"] == "SESSION_WINDOW_CLOSED"

    # Closing after ends_at is allowed once a session was opened in time.
    late_close_session = create_session_ok(
        client,
        headers,
        course_id,
        now - timedelta(minutes=5),
        now + timedelta(minutes=10),
        title="Close late",
    )
    assert action(client, headers, late_close_session["id"], "open").status_code == 200
    stored = db.get(AttendanceSession, uuid.UUID(late_close_session["id"]))
    assert stored is not None
    stored.ends_at = base_now() - timedelta(minutes=1)
    db.commit()

    late_close = action(client, headers, late_close_session["id"], "close")
    assert late_close.status_code == 200, late_close.text
    assert late_close.json()["status"] == "CLOSED"

    audit_actions = db.scalars(
        select(AuditLog.action)
        .where(AuditLog.entity_id == uuid.UUID(session["id"]))
        .order_by(AuditLog.id.asc())
    ).all()
    assert audit_actions == ["SESSION_CREATED", "SESSION_OPENED", "SESSION_CLOSED"]


def test_cancel_rules_with_and_without_attendance(client: TestClient, admin, db) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.cancel@attendx.edu",
        employee_id="SESS-CANCEL",
        code="SESS501-A",
    )
    headers = ctx["faculty_headers"]
    course_id = ctx["course"]["id"]
    now = base_now()

    scheduled = create_session_ok(
        client,
        headers,
        course_id,
        now - timedelta(minutes=30),
        now - timedelta(minutes=20),
        title="Scheduled cancel",
    )
    cancelled = action(client, headers, scheduled["id"], "cancel")
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"
    assert cancelled.json()["cancelled_at"] is not None
    assert action(client, headers, scheduled["id"], "cancel").status_code == 409

    open_empty = create_session_ok(
        client,
        headers,
        course_id,
        now - timedelta(minutes=10),
        now + timedelta(minutes=10),
        title="Open cancel",
    )
    assert action(client, headers, open_empty["id"], "open").status_code == 200
    assert action(client, headers, open_empty["id"], "cancel").status_code == 200

    student = create_student(
        client,
        ctx["admin_headers"],
        email="session.cancel.student@attendx.edu",
        roll_number="SESS-CAN-1",
    )
    assert enrol(client, ctx["admin_headers"], course_id, [student["id"]]).status_code == 200

    open_with_attendance = create_session_ok(
        client,
        headers,
        course_id,
        now + timedelta(minutes=20),
        now + timedelta(minutes=30),
        title="Open with attendance",
    )
    assert action(client, headers, open_with_attendance["id"], "open").status_code == 200
    db.add(
        Attendance(
            session_id=uuid.UUID(open_with_attendance["id"]),
            student_id=uuid.UUID(student["id"]),
            status=AttendanceStatus.MANUAL_VERIFIED,
            method=AttendanceMethod.MANUAL,
            verified_by=uuid.UUID(ctx["faculty"]["id"]),
            manual_reason_code=ManualReasonCode.BATTERY_DEAD,
        )
    )
    db.commit()

    blocked = action(client, headers, open_with_attendance["id"], "cancel")
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "SESSION_HAS_ATTENDANCE"
    assert action(client, headers, open_with_attendance["id"], "close").status_code == 200


def test_only_one_open_session_per_class(client: TestClient, admin) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.oneopen@attendx.edu",
        employee_id="SESS-ONEOPEN",
        code="SESS601-A",
    )
    headers = ctx["faculty_headers"]
    course_id = ctx["course"]["id"]
    now = base_now()

    first = create_session_ok(
        client, headers, course_id, now + timedelta(hours=1), now + timedelta(hours=1, minutes=10)
    )
    second = create_session_ok(
        client,
        headers,
        course_id,
        now + timedelta(hours=1, minutes=10),
        now + timedelta(hours=1, minutes=20),
    )

    assert action(client, headers, first["id"], "open").status_code == 200
    blocked = action(client, headers, second["id"], "open")
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "SESSION_ALREADY_OPEN"

    assert action(client, headers, first["id"], "close").status_code == 200
    assert action(client, headers, second["id"], "open").status_code == 200


def test_session_list_scope_filters_and_pagination(client: TestClient, admin) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.list@attendx.edu",
        employee_id="SESS-LIST",
        code="SESS701-A",
    )
    headers = ctx["faculty_headers"]
    admin_headers_value = ctx["admin_headers"]
    course_a = ctx["course"]["id"]

    course_b_response = create_class(
        client,
        admin_headers_value,
        faculty_id=ctx["faculty"]["id"],
        geofence_id=ctx["geofence"]["id"],
        code="SESS702-A",
        name="Networks Lab",
    )
    assert course_b_response.status_code == 201
    course_b = course_b_response.json()["id"]

    other_ctx = build_course(
        client,
        admin,
        faculty_email="session.list.other@attendx.edu",
        employee_id="SESS-LIST2",
        code="SESS703-A",
    )

    now = base_now()
    day1 = (now + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0)
    s1 = create_session_ok(
        client, headers, course_a, day1, day1 + timedelta(minutes=15), title="A1"
    )
    s2 = create_session_ok(
        client,
        headers,
        course_a,
        day1 + timedelta(hours=1),
        day1 + timedelta(hours=1, minutes=15),
        title="A2",
    )
    s3 = create_session_ok(
        client,
        headers,
        course_b,
        day1 + timedelta(days=1),
        day1 + timedelta(days=1, minutes=15),
        title="B1",
    )
    create_session_ok(
        client,
        other_ctx["faculty_headers"],
        other_ctx["course"]["id"],
        day1 + timedelta(days=2),
        day1 + timedelta(days=2, minutes=15),
        title="Other faculty",
    )

    faculty_list = client.get("/api/v1/sessions", headers=headers)
    assert faculty_list.status_code == 200, faculty_list.text
    assert faculty_list.json()["total"] == 3
    assert [item["id"] for item in faculty_list.json()["items"]] == [s3["id"], s2["id"], s1["id"]]

    admin_list = client.get("/api/v1/sessions", headers=admin_headers_value)
    assert admin_list.status_code == 200
    assert admin_list.json()["total"] == 4

    by_class = client.get(
        f"/api/v1/sessions?class_id={course_a}", headers=headers
    )
    assert by_class.status_code == 200
    assert by_class.json()["total"] == 2

    assert action(client, headers, s1["id"], "open").status_code == 200
    by_status = client.get("/api/v1/sessions?status=OPEN", headers=headers)
    assert by_status.status_code == 200
    assert [item["id"] for item in by_status.json()["items"]] == [s1["id"]]

    from_date = day1.date().isoformat()
    by_date = client.get(
        f"/api/v1/sessions?from_date={from_date}&to_date={from_date}",
        headers=headers,
    )
    assert by_date.status_code == 200, by_date.text
    assert by_date.json()["total"] == 2

    previous_day = (day1 - timedelta(days=1)).date().isoformat()
    invalid_range = client.get(
        f"/api/v1/sessions?from_date={day1.date().isoformat()}&to_date={previous_day}",
        headers=headers,
    )
    assert invalid_range.status_code == 422

    page = client.get("/api/v1/sessions?page=1&page_size=2", headers=headers)
    assert page.status_code == 200
    assert page.json()["total"] == 3
    assert page.json()["total_pages"] == 2
    assert len(page.json()["items"]) == 2

    student = create_student(
        client,
        admin_headers_value,
        email="session.list.student@attendx.edu",
        roll_number="SESS-LIST-STU",
    )
    student_headers = login_headers(
        client, email=student["email"], password=STUDENT_PASSWORD
    )
    assert client.get("/api/v1/sessions", headers=student_headers).status_code == 403


def insert_open_session(
    db,
    ctx: dict,
    *,
    starts_at: datetime,
    ends_at: datetime,
    class_id: str | None = None,
) -> dict:
    attendance_session = AttendanceSession(
        class_id=uuid.UUID(class_id or ctx["course"]["id"]),
        faculty_id=uuid.UUID(ctx["faculty"]["id"]),
        geofence_id=uuid.UUID(ctx["geofence"]["id"]),
        title="Direct open past session",
        center_snapshot="POINT(77.594562 12.971598)",
        radius_m_snapshot=30,
        starts_at=starts_at,
        ends_at=ends_at,
        status=SessionStatus.OPEN,
        opened_at=starts_at,
        created_by=uuid.UUID(ctx["faculty"]["id"]),
    )
    db.add(attendance_session)
    db.commit()
    db.refresh(attendance_session)
    return {"id": str(attendance_session.id)}


def test_active_sessions_for_student_and_faculty(client: TestClient, admin, db) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.active@attendx.edu",
        employee_id="SESS-ACTIVE",
        code="SESS801-A",
    )
    headers = ctx["faculty_headers"]
    course_id = ctx["course"]["id"]
    now = base_now()

    student = create_student(
        client,
        ctx["admin_headers"],
        email="session.active.student@attendx.edu",
        roll_number="SESS-ACT-1",
    )
    assert enrol(client, ctx["admin_headers"], course_id, [student["id"]]).status_code == 200
    student_headers = login_headers(
        client, email=student["email"], password=STUDENT_PASSWORD
    )

    unenrolled = create_student(
        client,
        ctx["admin_headers"],
        email="session.active.outsider@attendx.edu",
        roll_number="SESS-ACT-2",
    )
    outsider_headers = login_headers(
        client, email=unenrolled["email"], password=STUDENT_PASSWORD
    )

    active = create_session_ok(
        client,
        headers,
        course_id,
        now - timedelta(minutes=5),
        now + timedelta(minutes=10),
        title="Active now",
    )
    assert action(client, headers, active["id"], "open").status_code == 200

    # A future session that is already OPEN belongs to another class because
    # only one session per class may be OPEN at a time.
    future_course_response = create_class(
        client,
        ctx["admin_headers"],
        faculty_id=ctx["faculty"]["id"],
        geofence_id=ctx["geofence"]["id"],
        code="SESS802-A",
        name="Future Lab",
    )
    assert future_course_response.status_code == 201, future_course_response.text
    future_open = create_session_ok(
        client,
        headers,
        future_course_response.json()["id"],
        now + timedelta(hours=1),
        now + timedelta(hours=1, minutes=15),
        title="Future open",
    )
    assert action(client, headers, future_open["id"], "open").status_code == 200

    past_course_response = create_class(
        client,
        ctx["admin_headers"],
        faculty_id=ctx["faculty"]["id"],
        geofence_id=ctx["geofence"]["id"],
        code="SESS803-A",
        name="Past Lab",
    )
    assert past_course_response.status_code == 201, past_course_response.text
    insert_open_session(
        db,
        ctx,
        starts_at=now - timedelta(minutes=30),
        ends_at=now - timedelta(minutes=20),
        class_id=past_course_response.json()["id"],
    )

    db.add(
        Attendance(
            session_id=uuid.UUID(active["id"]),
            student_id=uuid.UUID(student["id"]),
            status=AttendanceStatus.MANUAL_VERIFIED,
            method=AttendanceMethod.MANUAL,
            verified_by=uuid.UUID(ctx["faculty"]["id"]),
            manual_reason_code=ManualReasonCode.GPS_UNAVAILABLE,
        )
    )
    db.commit()

    student_active = client.get("/api/v1/sessions/active", headers=student_headers)
    assert student_active.status_code == 200, student_active.text
    assert student_active.json()["total"] == 1
    item = student_active.json()["items"][0]
    assert item["id"] == active["id"]
    assert item["my_attendance_status"] == "MANUAL_VERIFIED"
    assert item["server_time"] is not None

    outsider_active = client.get("/api/v1/sessions/active", headers=outsider_headers)
    assert outsider_active.status_code == 200
    assert outsider_active.json()["total"] == 0

    faculty_active = client.get("/api/v1/sessions/active", headers=headers)
    assert faculty_active.status_code == 200
    assert faculty_active.json()["total"] == 1
    assert faculty_active.json()["items"][0]["id"] == active["id"]
    assert faculty_active.json()["items"][0]["my_attendance_status"] is None

    assert client.get("/api/v1/sessions/active", headers=ctx["admin_headers"]).status_code == 403


def test_session_detail_access(client: TestClient, admin) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.detail@attendx.edu",
        employee_id="SESS-DETAIL",
        code="SESS901-A",
    )
    headers = ctx["faculty_headers"]
    course_id = ctx["course"]["id"]
    now = base_now()
    session = create_session_ok(
        client,
        headers,
        course_id,
        now + timedelta(hours=2),
        now + timedelta(hours=2, minutes=15),
    )

    enrolled = create_student(
        client,
        ctx["admin_headers"],
        email="session.detail.in@attendx.edu",
        roll_number="SESS-DET-1",
    )
    assert enrol(client, ctx["admin_headers"], course_id, [enrolled["id"]]).status_code == 200
    enrolled_headers = login_headers(
        client, email=enrolled["email"], password=STUDENT_PASSWORD
    )

    outsider = create_student(
        client,
        ctx["admin_headers"],
        email="session.detail.out@attendx.edu",
        roll_number="SESS-DET-2",
    )
    outsider_headers = login_headers(
        client, email=outsider["email"], password=STUDENT_PASSWORD
    )
    other_headers = other_faculty_headers(
        client,
        ctx["admin_headers"],
        email="session.detail.fac@attendx.edu",
        employee_id="SESS-DETAIL2",
    )

    for allowed_headers in (ctx["admin_headers"], headers, enrolled_headers):
        response = client.get(f"/api/v1/sessions/{session['id']}", headers=allowed_headers)
        assert response.status_code == 200, response.text
        assert response.json()["id"] == session["id"]

    outsider_detail = client.get(
        f"/api/v1/sessions/{session['id']}", headers=outsider_headers
    )
    assert outsider_detail.status_code == 403
    other_detail = client.get(
        f"/api/v1/sessions/{session['id']}", headers=other_headers
    )
    assert other_detail.status_code == 403

    missing = client.get(f"/api/v1/sessions/{uuid.uuid4()}", headers=ctx["admin_headers"])
    assert missing.status_code == 404


def test_missing_session_lifecycle_returns_404(client: TestClient, admin) -> None:
    ctx = build_course(
        client,
        admin,
        faculty_email="session.missing@attendx.edu",
        employee_id="SESS-MISS",
        code="SESS1001-A",
    )
    missing_id = str(uuid.uuid4())
    for verb in ("open", "close", "cancel"):
        response = action(client, ctx["faculty_headers"], missing_id, verb)
        assert response.status_code == 404, response.text
        assert response.json()["error"]["code"] == "NOT_FOUND"
