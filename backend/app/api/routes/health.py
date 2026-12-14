from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Response
from sqlalchemy import text

from app.core.config import settings
from app.db.session import get_engine

logger = logging.getLogger("attendx.health")

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    summary="Service health",
    description="Liveness check for the AttendX API. It does not verify the database.",
)
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "time": datetime.now(UTC).isoformat(),
    }


@router.get(
    "/ready",
    summary="Service readiness",
    description=(
        "Readiness check. Verifies the database connection and that PostGIS is installed. "
        "It never exposes the connection string, host or credentials."
    ),
)
def ready(response: Response) -> dict[str, Any]:
    now = datetime.now(UTC).isoformat()
    try:
        with get_engine().connect() as connection:
            connection.execute(text("select 1"))
            postgis = connection.execute(text("select postgis_version()")).scalar()
        version = str(postgis).split()[0] if postgis else None
        return {
            "status": "ready",
            "database": "ok",
            "postgis": version,
            "time": now,
        }
    except Exception as exc:  # noqa: BLE001 - readiness must fail closed
        logger.warning("readiness check failed: %s", type(exc).__name__)
        response.status_code = 503
        return {
            "status": "not_ready",
            "database": "unavailable",
            "postgis": None,
            "time": now,
        }
