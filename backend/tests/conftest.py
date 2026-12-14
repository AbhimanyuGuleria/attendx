import os

os.environ["DATABASE_URL"] = "sqlite+pysqlite:///:memory:"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["LOG_REQUESTS"] = "false"
os.environ["JWT_SECRET_KEY"] = "test-only-jwt-secret-0123456789abcdef"
os.environ["ENVIRONMENT"] = "development"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app.models  # noqa: E402,F401
from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_engine, get_sessionmaker  # noqa: E402
from app.main import app  # noqa: E402
from app.models.auth import User  # noqa: E402
from app.models.enums import UserRole  # noqa: E402

ADMIN_EMAIL = "admin@attendx.edu"
ADMIN_PASSWORD = "AdminPass123456"
STUDENT_EMAIL = "student@attendx.edu"
STUDENT_PASSWORD = "StudentPass123456"

engine = get_engine()
Base.metadata.create_all(engine)


@pytest.fixture(autouse=True)
def clean_database():
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())
    yield


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def db():
    session = get_sessionmaker()()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def admin(db):
    user = User(
        email=ADMIN_EMAIL,
        password_hash=hash_password(ADMIN_PASSWORD),
        full_name="Test Administrator",
        role=UserRole.ADMIN,
        is_active=True,
        token_version=0,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def register_student(
    client: TestClient,
    *,
    email: str = STUDENT_EMAIL,
    password: str = STUDENT_PASSWORD,
    roll_number: str = "CS22-041",
    full_name: str = "Asha Sharma",
):
    return client.post(
        "/api/v1/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "password": password,
            "roll_number": roll_number,
            "department": "Computer Science",
            "phone": "+91-9000000000",
        },
    )


def login(
    client: TestClient,
    *,
    email: str,
    password: str,
    installation_id: str | None = None,
):
    payload = {"email": email, "password": password}
    if installation_id is not None:
        payload["device"] = {
            "installation_id": installation_id,
            "platform": "ANDROID",
            "manufacturer": "Google",
            "model": "Pixel 7",
            "os_version": "Android 15",
            "app_version": "0.1.0",
        }
    return client.post("/api/v1/auth/login", json=payload)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def admin_headers(client: TestClient, admin) -> dict[str, str]:
    response = login(client, email=admin.email, password=ADMIN_PASSWORD)
    assert response.status_code == 200, response.text
    return bearer(response.json()["access_token"])
