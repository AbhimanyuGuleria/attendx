from __future__ import annotations

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from tests.test_checkin import (
    build_context,
    check_in_payload,
    submit_check_in,
)
from tests.test_classes import create_student, enrol
from tests.test_manual_attendance import manual_payload, submit_manual


def history(client: TestClient, headers: dict[str, str], params: dict | None = None):
    return client.get(
        "/api/v1/attendance/history",
        headers=headers,
        params=params or {},
    )


def test_student_history_is_scoped_to_self(client: TestClient, admin) -> None:
    ctx = build_context(client, admin)
    other_student = create_student(
        client,
        ctx["admin_headers"],
        email="history.other.student@attendx.edu",
        roll_number="HIS-OTHER-2",
    )
    enrolled = enrol(
        client, ctx["admin_headers"], ctx["course"]["id"], [other_student["id"]]
    )
    assert enrolled.status_code == 200, enrolled.text

    gps = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"])
    )
    assert gps.status_code == 201, gps.text

    manual = submit_manual(
        client,
        ctx["faculty_headers"],
        manual_payload(ctx["session"]["id"], other_student["id"]),
    )
    assert manual.status_code == 201, manual.text

    own = history(
        client,
        ctx["student_headers"],
        {"student_id": other_student["id"], "page_size": 100},
    )
    assert own.status_code == 200, own.text
    body = own.json()
    assert body["total"] == 1
    assert body["total_pages"] == 1
    assert body["items"][0]["attendance_id"] == gps.json()["attendance_id"]
    assert body["items"][0]["student"]["id"] == ctx["student"]["id"]
    assert body["items"][0]["student"]["roll_number"] == ctx["student"]["roll_number"]
    assert body["items"][0]["class"]["id"] == ctx["course"]["id"]
    assert body["items"][0]["status"] == "GPS_VERIFIED"
    assert body["items"][0]["method"] == "GPS"

    filtered = history(
        client,
        ctx["student_headers"],
        {"status": "MANUAL_VERIFIED"},
    )
    assert filtered.status_code == 200, filtered.text
    assert filtered.json()["total"] == 0
    assert filtered.json()["items"] == []


def test_faculty_and_admin_history_scopes(client: TestClient, admin) -> None:
    first = build_context(client, admin)
    first_check_in = submit_check_in(
        client, first, check_in_payload(first["session"]["id"])
    )
    assert first_check_in.status_code == 201, first_check_in.text

    second = build_context(
        client,
        admin,
        code="HIS202-A",
        faculty_email="history.second.faculty@attendx.edu",
        employee_id="HIS-F2",
        student_email="history.second.student@attendx.edu",
        roll_number="HIS-STU-2",
        installation_id="9d8c7b6a-5e4f-4a3b-9c1a-2f7e8d9c0b1a",
    )
    second_manual = submit_manual(
        client,
        second["faculty_headers"],
        manual_payload(second["session"]["id"], second["student"]["id"]),
    )
    assert second_manual.status_code == 201, second_manual.text

    faculty_history = history(client, first["faculty_headers"])
    assert faculty_history.status_code == 200, faculty_history.text
    faculty_body = faculty_history.json()
    assert faculty_body["total"] == 1
    assert faculty_body["items"][0]["attendance_id"] == first_check_in.json()["attendance_id"]

    faculty_filtered = history(
        client,
        first["faculty_headers"],
        {"student_id": second["student"]["id"]},
    )
    assert faculty_filtered.status_code == 200, faculty_filtered.text
    assert faculty_filtered.json()["total"] == 0

    admin_history = history(client, first["admin_headers"], {"page_size": 100})
    assert admin_history.status_code == 200, admin_history.text
    admin_body = admin_history.json()
    assert admin_body["total"] == 2
    assert {
        item["attendance_id"] for item in admin_body["items"]
    } == {
        first_check_in.json()["attendance_id"],
        second_manual.json()["attendance_id"],
    }


def test_history_date_range_and_validation(client: TestClient, admin) -> None:
    ctx = build_context(client, admin)
    check_in = submit_check_in(
        client, ctx, check_in_payload(ctx["session"]["id"])
    )
    assert check_in.status_code == 201, check_in.text

    today = datetime.now(UTC).date().isoformat()
    in_range = history(
        client,
        ctx["student_headers"],
        {"from_date": today, "to_date": today},
    )
    assert in_range.status_code == 200, in_range.text
    assert in_range.json()["total"] == 1

    out_of_range = history(
        client,
        ctx["student_headers"],
        {"from_date": "2020-01-02", "to_date": "2020-01-01"},
    )
    assert out_of_range.status_code == 422, out_of_range.text
    assert out_of_range.json()["error"]["code"] == "VALIDATION_ERROR"
