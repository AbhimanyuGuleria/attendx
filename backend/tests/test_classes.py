from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models.academic import CourseClass, Enrollment
from app.models.attendance import Attendance
from app.models.audit import AuditLog
from app.models.enums import (
    AttendanceMethod,
    AttendanceStatus,
    EnrollmentStatus,
    ManualReasonCode,
    SessionStatus,
)
from app.models.session import Session
from tests.conftest import admin_headers, bearer, login

FACULTY_PASSWORD = "FacultyPass123456"
STUDENT_PASSWORD = "StudentPass123456"


def create_faculty(
    client: TestClient,
    headers: dict[str, str],
    *,
    email: str = "faculty@attendx.edu",
    employee_id: str = "FAC-200",
    full_name: str = "Dr. Meera Rao",
) -> dict:
    response = client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "full_name": full_name,
            "email": email,
            "password": FACULTY_PASSWORD,
            "role": "FACULTY",
            "employee_id": employee_id,
            "department": "Computer Science",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_student(
    client: TestClient,
    headers: dict[str, str],
    *,
    email: str,
    roll_number: str,
    full_name: str = "Student One",
) -> dict:
    response = client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "full_name": full_name,
            "email": email,
            "password": STUDENT_PASSWORD,
            "role": "STUDENT",
            "roll_number": roll_number,
            "department": "Computer Science",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def login_headers(client: TestClient, *, email: str, password: str) -> dict[str, str]:
    response = login(client, email=email, password=password)
    assert response.status_code == 200, response.text
    return bearer(response.json()["access_token"])


def create_geofence(
    client: TestClient,
    headers: dict[str, str],
    *,
    name: str = "CS Block Room 204",
    latitude: float = 12.971598,
    longitude: float = 77.594562,
    radius_m: int = 30,
) -> dict:
    response = client.post(
        "/api/v1/geofences",
        headers=headers,
        json={
            "name": name,
            "latitude": latitude,
            "longitude": longitude,
            "radius_m": radius_m,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def class_payload(
    *,
    faculty_id: str,
    geofence_id: str,
    code: str = "CS301-A",
    name: str = "DBMS Lab",
    subject: str = "Database Management Systems",
) -> dict:
    return {
        "code": code,
        "name": name,
        "subject": subject,
        "department": "Computer Science",
        "semester": "5",
        "faculty_id": faculty_id,
        "geofence_id": geofence_id,
    }


def create_class(
    client: TestClient,
    headers: dict[str, str],
    *,
    faculty_id: str,
    geofence_id: str,
    code: str = "CS301-A",
    name: str = "DBMS Lab",
):
    return client.post(
        "/api/v1/classes",
        headers=headers,
        json=class_payload(
            faculty_id=faculty_id, geofence_id=geofence_id, code=code, name=name
        ),
    )


def enrol(
    client: TestClient,
    headers: dict[str, str],
    class_id: str,
    student_ids: list[str],
):
    return client.post(
        f"/api/v1/classes/{class_id}/enrollments",
        headers=headers,
        json={"student_ids": student_ids},
    )


def test_admin_creates_class_and_normalizes_code(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    geofence = create_geofence(client, headers)

    response = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code=" cs301-a ",
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["code"] == "CS301-A"
    assert body["faculty"]["id"] == faculty["id"]
    assert body["faculty"]["full_name"] == "Dr. Meera Rao"
    assert body["geofence"]["id"] == geofence["id"]
    assert body["geofence"]["name"] == "CS Block Room 204"
    assert body["is_active"] is True

    stored = db.get(CourseClass, uuid.UUID(body["id"]))
    assert stored is not None
    assert stored.code == "CS301-A"

    listed = client.get("/api/v1/classes", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["id"] == body["id"]

    detail = client.get(f"/api/v1/classes/{body['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["code"] == "CS301-A"

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "CLASS_CREATED")
    ).all()
    assert len(audit) == 1
    assert audit[0].entity_id == uuid.UUID(body["id"])


def test_class_validation_and_duplicate_code(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    geofence = create_geofence(client, headers)

    invalid_payloads = [
        class_payload(faculty_id=faculty["id"], geofence_id=geofence["id"], code="CS 301"),
        class_payload(faculty_id=faculty["id"], geofence_id=geofence["id"], code="A" * 31),
        {
            **class_payload(faculty_id=faculty["id"], geofence_id=geofence["id"]),
            "name": "   ",
        },
        {
            **class_payload(faculty_id=faculty["id"], geofence_id=geofence["id"]),
            "subject": "",
        },
        {
            **class_payload(faculty_id=faculty["id"], geofence_id=geofence["id"]),
            "unexpected": True,
        },
    ]
    for payload in invalid_payloads:
        response = client.post("/api/v1/classes", headers=headers, json=payload)
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"

    created = create_class(
        client, headers, faculty_id=faculty["id"], geofence_id=geofence["id"]
    )
    assert created.status_code == 201

    duplicate = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code="cs301-a",
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CLASS_CODE_EXISTS"

    second = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code="CS302-B",
        name="Operating Systems Lab",
    )
    assert second.status_code == 201
    conflict = client.patch(
        f"/api/v1/classes/{second.json()['id']}",
        headers=headers,
        json={"code": "CS301-A"},
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "CLASS_CODE_EXISTS"


def test_class_requires_active_faculty_and_geofence(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    student = create_student(
        client, headers, email="student.ref@attendx.edu", roll_number="CS22-100"
    )
    geofence = create_geofence(client, headers)

    missing = "00000000-0000-0000-0000-000000000000"
    for faculty_id, geofence_id, code in (
        (missing, geofence["id"], "REF-1"),
        (student["id"], geofence["id"], "REF-2"),
        (faculty["id"], missing, "REF-3"),
    ):
        response = create_class(
            client,
            headers,
            faculty_id=faculty_id,
            geofence_id=geofence_id,
            code=code,
        )
        assert response.status_code == 422, response.text
        expected = (
            "FACULTY_INVALID" if faculty_id != faculty["id"] else "GEOFENCE_INVALID"
        )
        assert response.json()["error"]["code"] == expected

    # An inactive faculty account is not eligible.
    deactivated_faculty = client.post(
        f"/api/v1/users/{faculty['id']}/deactivate", headers=headers
    )
    assert deactivated_faculty.status_code == 200
    inactive_faculty = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code="REF-4",
    )
    assert inactive_faculty.status_code == 422
    assert inactive_faculty.json()["error"]["code"] == "FACULTY_INVALID"

    # An inactive geofence is not eligible for a new class.
    second_faculty = create_faculty(
        client,
        headers,
        email="faculty.ref@attendx.edu",
        employee_id="FAC-REF",
    )
    deactivated_geofence = client.post(
        f"/api/v1/geofences/{geofence['id']}/deactivate", headers=headers
    )
    assert deactivated_geofence.status_code == 200
    inactive_geofence = create_class(
        client,
        headers,
        faculty_id=second_faculty["id"],
        geofence_id=geofence["id"],
        code="REF-5",
    )
    assert inactive_geofence.status_code == 422
    assert inactive_geofence.json()["error"]["code"] == "GEOFENCE_INVALID"


def test_student_sees_only_active_enrolled_classes(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    geofence = create_geofence(client, headers)
    class_a = create_class(
        client, headers, faculty_id=faculty["id"], geofence_id=geofence["id"]
    ).json()
    class_b = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code="CS302-B",
        name="Operating Systems Lab",
    ).json()
    student = create_student(
        client, headers, email="student.scope@attendx.edu", roll_number="CS22-101"
    )
    student_headers = login_headers(
        client, email=student["email"], password=STUDENT_PASSWORD
    )

    response = enrol(client, headers, class_a["id"], [student["id"]])
    assert response.status_code == 200, response.text
    assert response.json()["added"] == [student["id"]]

    listed = client.get("/api/v1/classes", headers=student_headers)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()["items"]] == [class_a["id"]]

    assert (
        client.get(f"/api/v1/classes/{class_a['id']}", headers=student_headers).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/classes/{class_b['id']}", headers=student_headers).status_code
        == 403
    )
    assert (
        client.get(
            "/api/v1/classes?include_inactive=true", headers=student_headers
        ).status_code
        == 403
    )

    deactivated = client.patch(
        f"/api/v1/classes/{class_a['id']}",
        headers=headers,
        json={"is_active": False},
    )
    assert deactivated.status_code == 200, deactivated.text
    assert client.get("/api/v1/classes", headers=student_headers).json()["total"] == 0
    assert (
        client.get(f"/api/v1/classes/{class_a['id']}", headers=student_headers).status_code
        == 403
    )

    reactivated = client.patch(
        f"/api/v1/classes/{class_a['id']}",
        headers=headers,
        json={"is_active": True},
    )
    assert reactivated.status_code == 200
    assert client.get("/api/v1/classes", headers=student_headers).json()["total"] == 1

    dropped = client.delete(
        f"/api/v1/classes/{class_a['id']}/enrollments/{student['id']}",
        headers=headers,
    )
    assert dropped.status_code == 200
    assert dropped.json()["status"] == "DROPPED"
    assert client.get("/api/v1/classes", headers=student_headers).json()["total"] == 0


def test_faculty_sees_only_assigned_classes(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    faculty_one = create_faculty(client, headers)
    faculty_two = create_faculty(
        client,
        headers,
        email="faculty.two@attendx.edu",
        employee_id="FAC-201",
        full_name="Dr. Arjun Nair",
    )
    geofence = create_geofence(client, headers)

    class_one = create_class(
        client, headers, faculty_id=faculty_one["id"], geofence_id=geofence["id"]
    ).json()
    class_two = create_class(
        client,
        headers,
        faculty_id=faculty_two["id"],
        geofence_id=geofence["id"],
        code="CS302-B",
        name="Operating Systems Lab",
    ).json()

    first_headers = login_headers(
        client, email=faculty_one["email"], password=FACULTY_PASSWORD
    )
    second_headers = login_headers(
        client, email=faculty_two["email"], password=FACULTY_PASSWORD
    )

    first_list = client.get("/api/v1/classes", headers=first_headers)
    assert first_list.status_code == 200
    assert [item["id"] for item in first_list.json()["items"]] == [class_one["id"]]
    assert (
        client.get(f"/api/v1/classes/{class_two['id']}", headers=first_headers).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/classes/{class_one['id']}",
            headers=first_headers,
            json={"name": "Unauthorised"},
        ).status_code
        == 403
    )
    assert (
        client.get("/api/v1/classes", headers=second_headers).json()["total"] == 1
    )

    assert (
        client.patch(
            f"/api/v1/classes/{class_two['id']}",
            headers=headers,
            json={"is_active": False},
        ).status_code
        == 200
    )
    assert client.get("/api/v1/classes", headers=second_headers).json()["total"] == 0
    inactive = client.get(
        "/api/v1/classes?include_inactive=true", headers=second_headers
    )
    assert inactive.status_code == 200
    assert [item["id"] for item in inactive.json()["items"]] == [class_two["id"]]
    assert client.get("/api/v1/classes", headers=headers).json()["total"] == 1
    admin_all = client.get(
        "/api/v1/classes?include_inactive=true", headers=headers
    )
    assert admin_all.status_code == 200
    assert admin_all.json()["total"] == 2


def test_bulk_enrollment_outcomes(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    geofence = create_geofence(client, headers)
    course = create_class(
        client, headers, faculty_id=faculty["id"], geofence_id=geofence["id"]
    ).json()

    student_a = create_student(
        client, headers, email="student.a@attendx.edu", roll_number="CS22-201"
    )
    student_b = create_student(
        client, headers, email="student.b@attendx.edu", roll_number="CS22-202"
    )
    student_c = create_student(
        client, headers, email="student.c@attendx.edu", roll_number="CS22-203"
    )
    inactive = create_student(
        client, headers, email="student.inactive@attendx.edu", roll_number="CS22-204"
    )
    assert (
        client.post(
            f"/api/v1/users/{inactive['id']}/deactivate", headers=headers
        ).status_code
        == 200
    )

    assert enrol(client, headers, course["id"], [student_b["id"]]).json()["added"] == [
        student_b["id"]
    ]
    assert enrol(client, headers, course["id"], [student_c["id"]]).json()["added"] == [
        student_c["id"]
    ]
    assert (
        client.delete(
            f"/api/v1/classes/{course['id']}/enrollments/{student_c['id']}",
            headers=headers,
        ).status_code
        == 200
    )

    missing = str(uuid.uuid4())
    response = enrol(
        client,
        headers,
        course["id"],
        [
            student_a["id"],
            student_a["id"],
            student_b["id"],
            student_c["id"],
            faculty["id"],
            inactive["id"],
            missing,
        ],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["added"] == [student_a["id"]]
    assert body["reactivated"] == [student_c["id"]]
    assert body["skipped"] == [student_b["id"]]
    assert [error["code"] for error in body["errors"]] == [
        "NOT_A_STUDENT",
        "STUDENT_INACTIVE",
        "STUDENT_NOT_FOUND",
    ]

    rows = db.scalars(
        select(Enrollment).where(Enrollment.class_id == uuid.UUID(course["id"]))
    ).all()
    assert len(rows) == 3
    by_student = {row.student_id: row for row in rows}
    assert by_student[uuid.UUID(student_a["id"])].status == EnrollmentStatus.ACTIVE
    assert by_student[uuid.UUID(student_c["id"])].status == EnrollmentStatus.ACTIVE
    assert by_student[uuid.UUID(student_c["id"])].dropped_at is None

    audit = db.scalars(
        select(AuditLog)
        .where(AuditLog.action == "ENROLLMENTS_UPDATED")
        .order_by(AuditLog.id.desc())
    ).first()
    assert audit is not None
    assert audit.details["added"] == [student_a["id"]]
    assert audit.details["reactivated"] == [student_c["id"]]

    assert (
        client.patch(
            f"/api/v1/classes/{course['id']}",
            headers=headers,
            json={"is_active": False},
        ).status_code
        == 200
    )
    inactive_response = enrol(client, headers, course["id"], [student_a["id"]])
    assert inactive_response.status_code == 409
    assert inactive_response.json()["error"]["code"] == "CLASS_INACTIVE"

    empty = client.post(
        f"/api/v1/classes/{course['id']}/enrollments",
        headers=headers,
        json={"student_ids": []},
    )
    assert empty.status_code == 422


def test_drop_enrollment_is_idempotent(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    geofence = create_geofence(client, headers)
    course = create_class(
        client, headers, faculty_id=faculty["id"], geofence_id=geofence["id"]
    ).json()
    student = create_student(
        client, headers, email="student.drop@attendx.edu", roll_number="CS22-301"
    )
    assert enrol(client, headers, course["id"], [student["id"]]).status_code == 200

    faculty_headers = login_headers(
        client, email=faculty["email"], password=FACULTY_PASSWORD
    )
    forbidden = client.delete(
        f"/api/v1/classes/{course['id']}/enrollments/{student['id']}",
        headers=faculty_headers,
    )
    assert forbidden.status_code == 403

    first = client.delete(
        f"/api/v1/classes/{course['id']}/enrollments/{student['id']}",
        headers=headers,
    )
    assert first.status_code == 200, first.text
    assert first.json()["status"] == "DROPPED"
    dropped_at = first.json()["dropped_at"]
    assert dropped_at is not None

    second = client.delete(
        f"/api/v1/classes/{course['id']}/enrollments/{student['id']}",
        headers=headers,
    )
    assert second.status_code == 200
    assert second.json()["status"] == "DROPPED"
    # SQLite stores the timestamp without tzinfo, so compare the instant rather
    # than the exact JSON suffix ("Z" versus no suffix).
    assert second.json()["dropped_at"].replace("Z", "") == dropped_at.replace("Z", "")

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "ENROLLMENT_DROPPED")
    ).all()
    assert len(audit) == 1

    missing = client.delete(
        f"/api/v1/classes/{course['id']}/enrollments/{uuid.uuid4()}",
        headers=headers,
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "ENROLLMENT_NOT_FOUND"


def test_class_roster_with_attendance_summary(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    geofence = create_geofence(client, headers)
    course = create_class(
        client, headers, faculty_id=faculty["id"], geofence_id=geofence["id"]
    ).json()

    student_a = create_student(
        client, headers, email="roster.a@attendx.edu", roll_number="CS22-401"
    )
    student_b = create_student(
        client, headers, email="roster.b@attendx.edu", roll_number="CS22-402"
    )
    student_c = create_student(
        client, headers, email="roster.c@attendx.edu", roll_number="CS22-403"
    )
    assert enrol(
        client,
        headers,
        course["id"],
        [student_a["id"], student_b["id"], student_c["id"]],
    ).status_code == 200
    assert (
        client.delete(
            f"/api/v1/classes/{course['id']}/enrollments/{student_c['id']}",
            headers=headers,
        ).status_code
        == 200
    )

    faculty_headers = login_headers(
        client, email=faculty["email"], password=FACULTY_PASSWORD
    )
    first_page = client.get(
        f"/api/v1/classes/{course['id']}/students?page_size=1",
        headers=faculty_headers,
    )
    assert first_page.status_code == 200, first_page.text
    assert first_page.json()["total"] == 2
    assert first_page.json()["total_pages"] == 2

    roster = client.get(
        f"/api/v1/classes/{course['id']}/students", headers=faculty_headers
    )
    assert roster.status_code == 200
    assert [item["student_id"] for item in roster.json()["items"]] == [
        student_a["id"],
        student_b["id"],
    ]
    assert [item["attendance_status"] for item in roster.json()["items"]] == [
        None,
        None,
    ]

    dropped = client.get(
        f"/api/v1/classes/{course['id']}/students?status=DROPPED",
        headers=faculty_headers,
    )
    assert dropped.status_code == 200
    assert [item["student_id"] for item in dropped.json()["items"]] == [
        student_c["id"]
    ]

    student_headers = login_headers(
        client, email=student_a["email"], password=STUDENT_PASSWORD
    )
    assert (
        client.get(
            f"/api/v1/classes/{course['id']}/students", headers=student_headers
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/classes/{course['id']}/students", headers=headers
        ).status_code
        == 200
    )

    now = datetime.now(UTC)
    attendance_session = Session(
        class_id=uuid.UUID(course["id"]),
        faculty_id=uuid.UUID(faculty["id"]),
        geofence_id=uuid.UUID(geofence["id"]),
        title="Week 1",
        center_snapshot="POINT(77.594562 12.971598)",
        radius_m_snapshot=30,
        starts_at=now - timedelta(minutes=5),
        ends_at=now + timedelta(minutes=10),
        status=SessionStatus.OPEN,
        opened_at=now,
        created_by=uuid.UUID(faculty["id"]),
    )
    db.add(attendance_session)
    db.commit()
    db.refresh(attendance_session)

    db.add(
        Attendance(
            session_id=attendance_session.id,
            student_id=uuid.UUID(student_a["id"]),
            status=AttendanceStatus.MANUAL_VERIFIED,
            method=AttendanceMethod.MANUAL,
            verified_by=uuid.UUID(faculty["id"]),
            manual_reason_code=ManualReasonCode.BATTERY_DEAD,
        )
    )
    db.commit()

    with_attendance = client.get(
        f"/api/v1/classes/{course['id']}/students?session_id={attendance_session.id}",
        headers=faculty_headers,
    )
    assert with_attendance.status_code == 200, with_attendance.text
    statuses = {
        item["student_id"]: item["attendance_status"]
        for item in with_attendance.json()["items"]
    }
    assert statuses[student_a["id"]] == "MANUAL_VERIFIED"
    assert statuses[student_b["id"]] is None

    other_course = create_class(
        client,
        headers,
        faculty_id=faculty["id"],
        geofence_id=geofence["id"],
        code="CS303-C",
        name="Networks Lab",
    ).json()
    other_session = Session(
        class_id=uuid.UUID(other_course["id"]),
        faculty_id=uuid.UUID(faculty["id"]),
        geofence_id=uuid.UUID(geofence["id"]),
        title="Other class",
        center_snapshot="POINT(77.594562 12.971598)",
        radius_m_snapshot=30,
        starts_at=now - timedelta(minutes=5),
        ends_at=now + timedelta(minutes=10),
        status=SessionStatus.OPEN,
        opened_at=now,
        created_by=uuid.UUID(faculty["id"]),
    )
    db.add(other_session)
    db.commit()
    db.refresh(other_session)

    mismatch = client.get(
        f"/api/v1/classes/{course['id']}/students?session_id={other_session.id}",
        headers=faculty_headers,
    )
    assert mismatch.status_code == 422
    assert mismatch.json()["error"]["code"] == "SESSION_NOT_IN_CLASS"


def test_class_update_and_conflicts(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)
    faculty_one = create_faculty(client, headers)
    faculty_two = create_faculty(
        client,
        headers,
        email="faculty.update@attendx.edu",
        employee_id="FAC-202",
    )
    geofence_one = create_geofence(client, headers)
    geofence_two = create_geofence(
        client, headers, name="CS Block Room 310", latitude=12.972, longitude=77.595
    )
    course = create_class(
        client, headers, faculty_id=faculty_one["id"], geofence_id=geofence_one["id"]
    ).json()
    other = create_class(
        client,
        headers,
        faculty_id=faculty_one["id"],
        geofence_id=geofence_one["id"],
        code="CS302-B",
        name="Operating Systems Lab",
    ).json()

    updated = client.patch(
        f"/api/v1/classes/{course['id']}",
        headers=headers,
        json={
            "code": "cs401-b",
            "name": "Advanced DBMS",
            "department": None,
            "faculty_id": faculty_two["id"],
            "geofence_id": geofence_two["id"],
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["code"] == "CS401-B"
    assert body["name"] == "Advanced DBMS"
    assert body["department"] is None
    assert body["faculty"]["id"] == faculty_two["id"]
    assert body["geofence"]["id"] == geofence_two["id"]

    conflict = client.patch(
        f"/api/v1/classes/{course['id']}",
        headers=headers,
        json={"code": other["code"]},
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "CLASS_CODE_EXISTS"

    for field in ("code", "name", "subject", "faculty_id", "geofence_id", "is_active"):
        nulled = client.patch(
            f"/api/v1/classes/{course['id']}",
            headers=headers,
            json={field: None},
        )
        assert nulled.status_code == 422, (field, nulled.text)
        assert nulled.json()["error"]["code"] == "VALIDATION_ERROR"

    student = create_student(
        client, headers, email="student.patch@attendx.edu", roll_number="CS22-501"
    )
    student_headers = login_headers(
        client, email=student["email"], password=STUDENT_PASSWORD
    )
    assert (
        client.patch(
            f"/api/v1/classes/{course['id']}",
            headers=student_headers,
            json={"name": "Unauthorised"},
        ).status_code
        == 403
    )

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "CLASS_UPDATED")
    ).all()
    assert len(audit) == 1

    stored = db.get(CourseClass, uuid.UUID(course["id"]))
    assert stored is not None
    assert stored.code == "CS401-B"
    assert stored.faculty_id == uuid.UUID(faculty_two["id"])
    assert stored.geofence_id == uuid.UUID(geofence_two["id"])


def test_deactivation_blocked_by_open_session(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)
    faculty = create_faculty(client, headers)
    geofence = create_geofence(client, headers)
    course = create_class(
        client, headers, faculty_id=faculty["id"], geofence_id=geofence["id"]
    ).json()

    now = datetime.now(UTC)
    attendance_session = Session(
        class_id=uuid.UUID(course["id"]),
        faculty_id=uuid.UUID(faculty["id"]),
        geofence_id=uuid.UUID(geofence["id"]),
        center_snapshot="POINT(77.594562 12.971598)",
        radius_m_snapshot=30,
        starts_at=now - timedelta(minutes=5),
        ends_at=now + timedelta(minutes=10),
        status=SessionStatus.OPEN,
        opened_at=now,
        created_by=uuid.UUID(faculty["id"]),
    )
    db.add(attendance_session)
    db.commit()
    db.refresh(attendance_session)

    blocked = client.patch(
        f"/api/v1/classes/{course['id']}",
        headers=headers,
        json={"is_active": False},
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "CLASS_HAS_OPEN_SESSION"

    # Simulate the session lifecycle ending elsewhere, then deactivate.
    db.delete(attendance_session)
    db.commit()
    allowed = client.patch(
        f"/api/v1/classes/{course['id']}",
        headers=headers,
        json={"is_active": False},
    )
    assert allowed.status_code == 200
    assert allowed.json()["is_active"] is False

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "CLASS_DEACTIVATED")
    ).all()
    assert len(audit) == 1


def test_missing_class_returns_404(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    missing = "00000000-0000-0000-0000-000000000000"

    assert client.get(f"/api/v1/classes/{missing}", headers=headers).status_code == 404
    assert (
        client.patch(
            f"/api/v1/classes/{missing}", headers=headers, json={"name": "Missing"}
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/classes/{missing}/enrollments",
            headers=headers,
            json={"student_ids": [str(uuid.uuid4())]},
        ).status_code
        == 404
    )
    assert (
        client.get(f"/api/v1/classes/{missing}/students", headers=headers).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/classes/{missing}/enrollments/{uuid.uuid4()}", headers=headers
        ).status_code
        == 404
    )
