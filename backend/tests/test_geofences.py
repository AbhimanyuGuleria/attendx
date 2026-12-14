from __future__ import annotations

import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models.academic import Geofence
from app.models.audit import AuditLog
from tests.conftest import (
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


def faculty_headers(client: TestClient, admin) -> dict[str, str]:
    headers = admin_headers(client, admin)
    created = create_faculty(client, headers)
    assert created.status_code == 201, created.text
    response = login(
        client, email="faculty@attendx.edu", password=FACULTY_PASSWORD
    )
    assert response.status_code == 200, response.text
    return bearer(response.json()["access_token"])


def geofence_payload(**overrides):
    payload = {
        "name": "CS Block Room 204",
        "address": "Computer Science Block, Room 204",
        "latitude": 12.971598,
        "longitude": 77.594562,
        "radius_m": 30,
    }
    payload.update(overrides)
    return payload


def create_geofence(client: TestClient, headers: dict[str, str], **overrides):
    return client.post(
        "/api/v1/geofences", headers=headers, json=geofence_payload(**overrides)
    )


def test_admin_creates_and_reads_geofence(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)

    created = create_geofence(client, headers)
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["name"] == "CS Block Room 204"
    assert body["latitude"] == 12.971598
    assert body["longitude"] == 77.594562
    assert body["radius_m"] == 30
    assert body["is_active"] is True

    stored = db.get(Geofence, uuid.UUID(body["id"]))
    assert stored is not None
    assert stored.center == "POINT(77.594562 12.971598)"

    fetched = client.get(f"/api/v1/geofences/{body['id']}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["latitude"] == 12.971598

    listed = client.get("/api/v1/geofences", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["id"] == body["id"]


def test_geofence_validation(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)

    for payload in (
        geofence_payload(name="   "),
        geofence_payload(radius_m=4),
        geofence_payload(radius_m=501),
        geofence_payload(latitude=91),
        geofence_payload(longitude=181),
    ):
        response = client.post("/api/v1/geofences", headers=headers, json=payload)
        assert response.status_code == 422, response.text

    extra = client.post(
        "/api/v1/geofences",
        headers=headers,
        json=geofence_payload(is_active=False),
    )
    assert extra.status_code == 422
    assert extra.json()["error"]["code"] == "VALIDATION_ERROR"


def test_student_cannot_access_geofences(client: TestClient) -> None:
    registered = register_student(client)
    headers = bearer(registered.json()["access_token"])

    assert client.get("/api/v1/geofences", headers=headers).status_code == 403
    assert (
        client.post(
            "/api/v1/geofences", headers=headers, json=geofence_payload()
        ).status_code
        == 403
    )


def test_faculty_can_read_but_not_mutate_geofences(
    client: TestClient, admin
) -> None:
    admin_auth = admin_headers(client, admin)
    created = create_geofence(client, admin_auth)
    assert created.status_code == 201
    geofence_id = created.json()["id"]

    headers = faculty_headers(client, admin)
    assert client.get("/api/v1/geofences", headers=headers).status_code == 200
    assert (
        client.get(f"/api/v1/geofences/{geofence_id}", headers=headers).status_code
        == 200
    )
    assert (
        client.get(
            "/api/v1/geofences?include_inactive=true", headers=headers
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/geofences", headers=headers, json=geofence_payload()
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/geofences/{geofence_id}",
            headers=headers,
            json={"radius_m": 40},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/geofences/{geofence_id}/deactivate", headers=headers
        ).status_code
        == 403
    )


def test_admin_updates_geofence(client: TestClient, admin, db) -> None:
    headers = admin_headers(client, admin)
    created = create_geofence(client, headers)
    geofence_id = created.json()["id"]

    updated = client.patch(
        f"/api/v1/geofences/{geofence_id}",
        headers=headers,
        json={
            "name": "CS Block Room 205",
            "address": None,
            "latitude": 13.0827,
            "longitude": 80.2707,
            "radius_m": 45,
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["name"] == "CS Block Room 205"
    assert body["address"] is None
    assert body["latitude"] == 13.0827
    assert body["longitude"] == 80.2707
    assert body["radius_m"] == 45

    stored = db.get(Geofence, uuid.UUID(geofence_id))
    assert stored is not None
    assert stored.center == "POINT(80.2707 13.0827)"

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "GEOFENCE_UPDATED")
    ).all()
    assert len(audit) == 1
    assert audit[0].entity_id == uuid.UUID(body["id"])


def test_update_requires_both_coordinates(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    created = create_geofence(client, headers)
    geofence_id = created.json()["id"]

    response = client.patch(
        f"/api/v1/geofences/{geofence_id}",
        headers=headers,
        json={"latitude": 13.0},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"

    for field in ("name", "radius_m", "latitude", "longitude"):
        nulled = client.patch(
            f"/api/v1/geofences/{geofence_id}",
            headers=headers,
            json={field: None},
        )
        assert nulled.status_code == 422, nulled.text
        assert nulled.json()["error"]["code"] == "VALIDATION_ERROR"

    both_null = client.patch(
        f"/api/v1/geofences/{geofence_id}",
        headers=headers,
        json={"latitude": None, "longitude": None},
    )
    assert both_null.status_code == 422, both_null.text
    assert both_null.json()["error"]["code"] == "VALIDATION_ERROR"


def test_deactivate_hides_from_default_list_and_is_idempotent(
    client: TestClient, admin, db
) -> None:
    headers = admin_headers(client, admin)
    created = create_geofence(client, headers)
    geofence_id = created.json()["id"]

    first = client.post(
        f"/api/v1/geofences/{geofence_id}/deactivate", headers=headers
    )
    assert first.status_code == 200
    assert first.json()["is_active"] is False

    second = client.post(
        f"/api/v1/geofences/{geofence_id}/deactivate", headers=headers
    )
    assert second.status_code == 200
    assert second.json()["is_active"] is False

    default_list = client.get("/api/v1/geofences", headers=headers)
    assert default_list.status_code == 200
    assert default_list.json()["total"] == 0

    all_list = client.get(
        "/api/v1/geofences?include_inactive=true", headers=headers
    )
    assert all_list.status_code == 200
    assert all_list.json()["total"] == 1

    audit = db.scalars(
        select(AuditLog).where(AuditLog.action == "GEOFENCE_DEACTIVATED")
    ).all()
    assert len(audit) == 1


def test_missing_geofence_returns_404(client: TestClient, admin) -> None:
    headers = admin_headers(client, admin)
    missing = "00000000-0000-0000-0000-000000000000"

    assert client.get(f"/api/v1/geofences/{missing}", headers=headers).status_code == 404
    assert (
        client.patch(
            f"/api/v1/geofences/{missing}", headers=headers, json={"radius_m": 40}
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/geofences/{missing}/deactivate", headers=headers
        ).status_code
        == 404
    )
