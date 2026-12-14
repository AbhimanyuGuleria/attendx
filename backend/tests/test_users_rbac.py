from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import (
    STUDENT_EMAIL,
    STUDENT_PASSWORD,
    admin_headers,
    bearer,
    login,
    register_student,
)

FACULTY_PASSWORD = "FacultyPass123456"


def create_faculty(
    client: TestClient,
    headers: dict[str, str],
    *,
    email: str = "faculty@attendx.edu",
    employee_id: str = "FAC-100",
):
    return client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "full_name": "Dr. Meera Rao",
            "email": email,
            "password": FACULTY_PASSWORD,
            "role": "FACULTY",
            "employee_id": employee_id,
            "department": "Computer Science",
        },
    )


def test_student_cannot_access_admin_user_list(client: TestClient) -> None:
    registered = register_student(client)
    headers = bearer(registered.json()["access_token"])

    response = client.get("/api/v1/users", headers=headers)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "AUTH_FORBIDDEN"


def test_admin_creates_faculty_and_faculty_cannot_manage_users(
    client: TestClient, admin
) -> None:
    headers = admin_headers(client, admin)

    created = create_faculty(client, headers)
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["role"] == "FACULTY"
    assert body["employee_id"] == "FAC-100"

    faculty_login = login(
        client, email="faculty@attendx.edu", password=FACULTY_PASSWORD
    )
    assert faculty_login.status_code == 200
    faculty_headers = bearer(faculty_login.json()["access_token"])

    forbidden = client.get("/api/v1/users", headers=faculty_headers)
    assert forbidden.status_code == 403

    own_profile = client.get(
        f"/api/v1/users/{body['id']}", headers=faculty_headers
    )
    assert own_profile.status_code == 200
    assert own_profile.json()["email"] == "faculty@attendx.edu"


def test_admin_user_search_and_pagination(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    assert create_faculty(client, headers).status_code == 201
    assert register_student(client).status_code == 201

    search = client.get("/api/v1/users?q=meera", headers=headers)
    assert search.status_code == 200
    assert search.json()["total"] == 1
    assert search.json()["items"][0]["full_name"] == "Dr. Meera Rao"

    paged = client.get("/api/v1/users?page=1&page_size=1", headers=headers)
    assert paged.status_code == 200
    assert len(paged.json()["items"]) == 1
    assert paged.json()["total"] == 3
    assert paged.json()["total_pages"] == 3

    students = client.get("/api/v1/users?role=STUDENT", headers=headers)
    assert students.status_code == 200
    assert students.json()["total"] == 1


def test_self_can_update_profile_but_not_role(client: TestClient) -> None:
    registered = register_student(client)
    headers = bearer(registered.json()["access_token"])
    user_id = registered.json()["user"]["id"]

    updated = client.patch(
        f"/api/v1/users/{user_id}",
        headers=headers,
        json={"full_name": "Asha S. Sharma", "phone": None},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["full_name"] == "Asha S. Sharma"
    assert updated.json()["phone"] is None

    forbidden = client.patch(
        f"/api/v1/users/{user_id}",
        headers=headers,
        json={"role": "ADMIN"},
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "AUTH_FORBIDDEN"


def test_student_cannot_read_another_profile(client: TestClient, db) -> None:
    first = register_student(client)
    second = register_student(
        client,
        email="second@attendx.edu",
        roll_number="CS22-099",
        full_name="Second Student",
    )
    headers = bearer(first.json()["access_token"])

    response = client.get(
        f"/api/v1/users/{second.json()['user']['id']}", headers=headers
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_admin_role_change_requires_consistent_fields_and_invalidates_token(
    client: TestClient, admin
) -> None:
    registered = register_student(client)
    student_id = registered.json()["user"]["id"]
    student_headers = bearer(registered.json()["access_token"])
    headers = admin_headers(client, admin)

    invalid = client.patch(
        f"/api/v1/users/{student_id}",
        headers=headers,
        json={"role": "FACULTY"},
    )
    assert invalid.status_code == 422
    assert invalid.json()["error"]["code"] == "VALIDATION_ERROR"

    changed = client.patch(
        f"/api/v1/users/{student_id}",
        headers=headers,
        json={
            "role": "FACULTY",
            "roll_number": None,
            "employee_id": "FAC-200",
        },
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["role"] == "FACULTY"
    assert changed.json()["roll_number"] is None

    stale = client.get("/api/v1/auth/me", headers=student_headers)
    assert stale.status_code == 401
    assert stale.json()["error"]["code"] == "AUTH_TOKEN_INVALID"

    relogin = login(client, email=STUDENT_EMAIL, password=STUDENT_PASSWORD)
    assert relogin.status_code == 200
    assert relogin.json()["user"]["role"] == "FACULTY"


def test_last_admin_cannot_be_deactivated(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)

    response = client.post(
        f"/api/v1/users/{admin.id}/deactivate", headers=headers
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "LAST_ADMIN"


def test_last_admin_cannot_lose_the_admin_role(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)

    response = client.patch(
        f"/api/v1/users/{admin.id}",
        headers=headers,
        json={"role": "STUDENT", "roll_number": "ADMIN-001"},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "LAST_ADMIN"

    still_admin = client.get("/api/v1/auth/me", headers=headers)
    assert still_admin.status_code == 200
    assert still_admin.json()["role"] == "ADMIN"


def test_admin_can_deactivate_and_activate_user(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    created = create_faculty(client, headers)
    user_id = created.json()["id"]

    faculty_login = login(
        client, email="faculty@attendx.edu", password=FACULTY_PASSWORD
    )
    faculty_headers = bearer(faculty_login.json()["access_token"])

    deactivated = client.post(
        f"/api/v1/users/{user_id}/deactivate", headers=headers
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False

    blocked_login = login(
        client, email="faculty@attendx.edu", password=FACULTY_PASSWORD
    )
    assert blocked_login.status_code == 403
    assert blocked_login.json()["error"]["code"] == "USER_INACTIVE"

    blocked_token = client.get("/api/v1/auth/me", headers=faculty_headers)
    assert blocked_token.status_code == 401
    assert blocked_token.json()["error"]["code"] == "AUTH_TOKEN_INVALID"

    activated = client.post(
        f"/api/v1/users/{user_id}/activate", headers=headers
    )
    assert activated.status_code == 200
    assert activated.json()["is_active"] is True

    relogin = login(
        client, email="faculty@attendx.edu", password=FACULTY_PASSWORD
    )
    assert relogin.status_code == 200


def test_admin_password_reset_invalidates_old_session(
    client: TestClient, admin
) -> None:
    headers = admin_headers(client, admin)
    created = create_faculty(client, headers)
    user_id = created.json()["id"]

    faculty_login = login(
        client, email="faculty@attendx.edu", password=FACULTY_PASSWORD
    )
    old_access = bearer(faculty_login.json()["access_token"])

    reset = client.post(f"/api/v1/users/{user_id}/reset-password", headers=headers)
    assert reset.status_code == 200, reset.text
    temporary_password = reset.json()["temporary_password"]
    assert len(temporary_password) >= 12

    stale = client.get("/api/v1/auth/me", headers=old_access)
    assert stale.status_code == 401

    new_login = login(
        client, email="faculty@attendx.edu", password=temporary_password
    )
    assert new_login.status_code == 200


def test_student_cannot_list_all_devices_but_can_list_own(
    client: TestClient,
) -> None:
    registered = register_student(client)
    headers = bearer(registered.json()["access_token"])

    forbidden = client.get("/api/v1/devices", headers=headers)
    assert forbidden.status_code == 403

    own = client.get("/api/v1/devices/me", headers=headers)
    assert own.status_code == 200
    assert own.json()["total"] == 0
