from __future__ import annotations

import uuid

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models.audit import AuditLog
from app.models.auth import Device, RefreshToken
from app.services.audit import request_ip
from app.services.tokens import utcnow
from tests.conftest import (
    ADMIN_PASSWORD,
    STUDENT_EMAIL,
    STUDENT_PASSWORD,
    admin_headers,
    bearer,
    login,
    register_student,
)


def test_request_ip_sanitizes_non_ip_hosts() -> None:
    class FakeClient:
        def __init__(self, host: str | None) -> None:
            self.host = host

    class FakeRequest:
        def __init__(self, client: FakeClient | None) -> None:
            self.client = client

    assert request_ip(FakeRequest(FakeClient("testclient"))) is None  # type: ignore[arg-type]
    assert request_ip(FakeRequest(FakeClient("127.0.0.1"))) == "127.0.0.1"  # type: ignore[arg-type]
    assert request_ip(FakeRequest(None)) is None  # type: ignore[arg-type]


def test_register_returns_student_and_working_access_token(
    client: TestClient, db
) -> None:
    response = register_student(client)

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["user"]["role"] == "STUDENT"
    assert body["user"]["email"] == STUDENT_EMAIL
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 900

    stored = db.scalar(select(RefreshToken))
    assert stored is not None
    assert stored.token_hash != body["refresh_token"]
    assert len(stored.token_hash) == 64

    me = client.get("/api/v1/auth/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200
    assert me.json()["email"] == STUDENT_EMAIL
    assert me.json()["role"] == "STUDENT"


def test_register_duplicate_email_returns_409(client: TestClient) -> None:
    assert register_student(client).status_code == 201

    response = register_student(client, roll_number="CS22-042")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"


def test_register_duplicate_roll_number_returns_409(client: TestClient) -> None:
    assert register_student(client).status_code == 201

    response = register_student(client, email="other@attendx.edu")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "ROLL_NUMBER_ALREADY_REGISTERED"


def test_register_weak_password_returns_policy_error(client: TestClient) -> None:
    response = register_student(client, password="short")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "PASSWORD_POLICY_VIOLATION"


def test_login_wrong_password_returns_401_and_audits(client: TestClient, db) -> None:
    assert register_student(client).status_code == 201

    response = login(client, email=STUDENT_EMAIL, password="WrongPass123456")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_INVALID_CREDENTIALS"

    actions = db.scalars(select(AuditLog.action)).all()
    assert "LOGIN_FAILED" in actions


def test_login_unknown_email_does_not_reveal_existence(
    client: TestClient, db
) -> None:
    response = login(
        client, email="missing@attendx.edu", password="MissingPass123456"
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_INVALID_CREDENTIALS"

    entry = db.scalar(select(AuditLog).where(AuditLog.action == "LOGIN_FAILED"))
    assert entry is not None
    assert entry.details["reason"] == "UNKNOWN_EMAIL"


def test_login_binds_device_and_enforces_limit(client: TestClient, db) -> None:
    assert register_student(client).status_code == 201
    installations = [str(uuid.uuid4()) for _ in range(3)]

    first = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installations[0],
    )
    assert first.status_code == 200, first.text
    assert first.json()["device"]["is_new"] is True
    device_id = first.json()["device"]["id"]

    same = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installations[1],
    )
    # A different installation is a second device.
    assert same.status_code == 200
    assert same.json()["device"]["is_new"] is True

    third = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installations[2],
    )
    assert third.status_code == 409
    assert third.json()["error"]["code"] == "DEVICE_LIMIT_REACHED"

    # Reusing the first installation updates it instead of creating another.
    first_device = db.get(Device, uuid.UUID(device_id))
    original_seen = first_device.last_seen_at
    again = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installations[0],
    )
    assert again.status_code == 200
    assert again.json()["device"]["is_new"] is False
    assert original_seen is not None

    active_count = db.scalar(
        select(func.count()).select_from(Device).where(Device.is_active.is_(True))
    )
    assert active_count == 2


def test_login_after_device_revocation_returns_403(
    client: TestClient, admin, db
) -> None:
    assert register_student(client).status_code == 201
    installation_id = str(uuid.uuid4())
    assert (
        login(
            client,
            email=STUDENT_EMAIL,
            password=STUDENT_PASSWORD,
            installation_id=installation_id,
        ).status_code
        == 200
    )

    headers = admin_headers(client, admin)
    student_id = db.scalar(
        select(Device.user_id).where(Device.is_active.is_(True))
    )
    devices = client.get(
        f"/api/v1/devices?user_id={student_id}", headers=headers
    )
    assert devices.status_code == 200
    device_id = devices.json()["items"][0]["id"]

    revoke = client.post(f"/api/v1/devices/{device_id}/revoke", headers=headers)
    assert revoke.status_code == 200, revoke.text
    assert revoke.json()["is_active"] is False

    blocked = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installation_id,
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "DEVICE_REVOKED"

    activate = client.post(f"/api/v1/devices/{device_id}/activate", headers=headers)
    assert activate.status_code == 200
    assert activate.json()["is_active"] is True

    allowed = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installation_id,
    )
    assert allowed.status_code == 200


def test_revoked_installation_stays_with_its_original_account(
    client: TestClient, admin, db
) -> None:
    assert register_student(client).status_code == 201
    installation_id = str(uuid.uuid4())
    first_login = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installation_id,
    )
    assert first_login.status_code == 200

    headers = admin_headers(client, admin)
    devices = client.get("/api/v1/devices?is_active=true", headers=headers)
    assert devices.status_code == 200
    device_id = devices.json()["items"][0]["id"]
    assert (
        client.post(f"/api/v1/devices/{device_id}/revoke", headers=headers).status_code
        == 200
    )

    second = register_student(
        client,
        email="second@attendx.edu",
        roll_number="CS22-099",
        full_name="Second Student",
    )
    assert second.status_code == 201

    blocked = login(
        client,
        email="second@attendx.edu",
        password=STUDENT_PASSWORD,
        installation_id=installation_id,
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "DEVICE_ALREADY_BOUND"


def test_refresh_rotation_and_reuse_detection(client: TestClient, db) -> None:
    registered = register_student(client)
    assert registered.status_code == 201
    first_refresh = registered.json()["refresh_token"]

    rotated = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": first_refresh}
    )
    assert rotated.status_code == 200, rotated.text
    second_refresh = rotated.json()["refresh_token"]
    assert second_refresh != first_refresh

    replay = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": first_refresh}
    )
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "AUTH_REFRESH_REUSED"

    # Reuse detection revokes the whole family, including the newest token.
    after_family_revocation = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": second_refresh}
    )
    assert after_family_revocation.status_code == 401
    assert after_family_revocation.json()["error"]["code"] == "AUTH_REFRESH_REUSED"

    entries = db.scalars(
        select(AuditLog).where(AuditLog.action == "REFRESH_TOKEN_REUSED")
    ).all()
    assert len(entries) >= 2


def test_refresh_device_bound_token_requires_matching_installation(
    client: TestClient, db
) -> None:
    assert register_student(client).status_code == 201
    installation_id = str(uuid.uuid4())
    logged_in = login(
        client,
        email=STUDENT_EMAIL,
        password=STUDENT_PASSWORD,
        installation_id=installation_id,
    )
    assert logged_in.status_code == 200
    refresh_token = logged_in.json()["refresh_token"]

    missing = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": refresh_token}
    )
    assert missing.status_code == 401
    assert missing.json()["error"]["code"] == "AUTH_TOKEN_INVALID"

    # The mismatch revoked the family.
    retry = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_token},
        headers={"X-Installation-Id": installation_id},
    )
    assert retry.status_code == 401
    assert retry.json()["error"]["code"] == "AUTH_REFRESH_REUSED"


def test_logout_is_idempotent_and_revokes_family(client: TestClient) -> None:
    registered = register_student(client)
    body = registered.json()
    headers = bearer(body["access_token"])
    payload = {"refresh_token": body["refresh_token"]}

    first = client.post("/api/v1/auth/logout", json=payload, headers=headers)
    assert first.status_code == 204

    second = client.post("/api/v1/auth/logout", json=payload, headers=headers)
    assert second.status_code == 204

    refresh = client.post("/api/v1/auth/refresh", json=payload)
    assert refresh.status_code == 401
    assert refresh.json()["error"]["code"] == "AUTH_REFRESH_REUSED"


def test_change_password_invalidates_existing_tokens(client: TestClient) -> None:
    registered = register_student(client)
    body = registered.json()
    headers = bearer(body["access_token"])

    wrong = client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "NotThePassword123",
            "new_password": "NewStudentPass123",
        },
        headers=headers,
    )
    assert wrong.status_code == 400
    assert wrong.json()["error"]["code"] == "CURRENT_PASSWORD_INCORRECT"

    changed = client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": STUDENT_PASSWORD,
            "new_password": "NewStudentPass123",
        },
        headers=headers,
    )
    assert changed.status_code == 204

    stale_access = client.get("/api/v1/auth/me", headers=headers)
    assert stale_access.status_code == 401
    assert stale_access.json()["error"]["code"] == "AUTH_TOKEN_INVALID"

    stale_refresh = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": body["refresh_token"]}
    )
    assert stale_refresh.status_code == 401
    assert stale_refresh.json()["error"]["code"] == "AUTH_REFRESH_REUSED"

    old_login = login(client, email=STUDENT_EMAIL, password=STUDENT_PASSWORD)
    assert old_login.status_code == 401

    new_login = login(
        client, email=STUDENT_EMAIL, password="NewStudentPass123"
    )
    assert new_login.status_code == 200


def test_missing_access_token_returns_error_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401
    body = response.json()
    assert body["error"]["code"] == "AUTH_TOKEN_INVALID"
    assert body["error"]["request_id"]
    assert response.headers["X-Request-ID"] == body["error"]["request_id"]


def test_admin_login_has_no_device(client: TestClient, admin) -> None:
    response = login(client, email=admin.email, password=ADMIN_PASSWORD)

    assert response.status_code == 200, response.text
    assert response.json()["device"] is None
    assert response.json()["user"]["role"] == "ADMIN"
    assert response.json()["user"]["id"] == str(admin.id)


def test_expired_refresh_token_is_rejected(client: TestClient, db) -> None:
    from datetime import timedelta

    registered = register_student(client)
    token = db.scalar(select(RefreshToken))
    token.issued_at = utcnow() - timedelta(days=8)
    token.expires_at = utcnow() - timedelta(days=1)
    db.commit()

    response = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": registered.json()["refresh_token"]},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_TOKEN_EXPIRED"
