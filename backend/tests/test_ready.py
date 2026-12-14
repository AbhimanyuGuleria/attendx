from __future__ import annotations

from fastapi.testclient import TestClient

import app.api.routes.health as health_module
from app.main import app


class FakeConnection:
    def __enter__(self) -> FakeConnection:
        return self

    def __exit__(self, *args: object) -> bool:
        return False

    def execute(self, statement: object) -> FakeConnection:
        return self

    def scalar(self) -> str:
        return "3.3 USE_GEOS=1 USE_PROJ=1"


class FakeEngine:
    def connect(self) -> FakeConnection:
        return FakeConnection()


class UnavailableEngine:
    def connect(self) -> FakeConnection:
        raise RuntimeError("database unavailable")


def test_ready_reports_database_and_postgis(monkeypatch) -> None:
    monkeypatch.setattr(health_module, "get_engine", lambda: FakeEngine())

    with TestClient(app) as client:
        response = client.get("/api/v1/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["database"] == "ok"
    assert body["postgis"] == "3.3"
    assert "password" not in response.text.lower()
    assert "pooler.supabase.com" not in response.text.lower()


def test_ready_fails_closed_without_database(monkeypatch) -> None:
    monkeypatch.setattr(health_module, "get_engine", lambda: UnavailableEngine())

    with TestClient(app) as client:
        response = client.get("/api/v1/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "not_ready"
    assert body["database"] == "unavailable"
    assert body["postgis"] is None
    assert "password" not in response.text.lower()
