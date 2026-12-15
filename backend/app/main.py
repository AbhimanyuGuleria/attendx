from __future__ import annotations

import logging
import time
import uuid
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.routes import (
    admin,
    attendance,
    audit_logs,
    auth,
    classes,
    devices,
    geofences,
    health,
    reports,
    sessions,
    users,
)
from app.core.config import settings
from app.core.errors import AppError, error_body

logger = logging.getLogger("attendx")


def _request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "unknown")


def _error_response(
    *,
    request: Request,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content=error_body(
            code=code,
            message=message,
            request_id=_request_id(request),
            details=details,
        ),
        headers=headers,
    )


def create_app() -> FastAPI:
    if not logging.getLogger().handlers:
        logging.basicConfig(
            level=getattr(logging, settings.log_level.upper(), logging.INFO),
            format="%(asctime)s %(levelname)s %(name)s %(message)s",
        )

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Geolocation attendance API for AttendX. GPS evidence is evaluated "
            "server-side; client decisions are never trusted."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def request_context(request: Request, call_next):  # type: ignore[no-untyped-def]
        supplied = request.headers.get("x-request-id")
        try:
            request_id = str(uuid.UUID(supplied)) if supplied else str(uuid.uuid4())
        except ValueError:
            request_id = str(uuid.uuid4())
        request.state.request_id = request_id
        started = time.perf_counter()

        try:
            response = await call_next(request)
        except Exception:
            logger.exception(
                "unhandled error method=%s path=%s request_id=%s",
                request.method,
                request.url.path,
                request_id,
            )
            response = JSONResponse(
                status_code=500,
                content=error_body(
                    code="INTERNAL_ERROR",
                    message="An unexpected error occurred.",
                    request_id=request_id,
                ),
            )

        duration_ms = (time.perf_counter() - started) * 1000
        response.headers["X-Request-ID"] = request_id
        if settings.log_requests:
            logger.info(
                "%s %s -> %s %.1fms request_id=%s",
                request.method,
                request.url.path,
                response.status_code,
                duration_ms,
                request_id,
            )
        return response

    @application.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
        return _error_response(
            request=request,
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            details=exc.details,
            headers=exc.headers,
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        fields = []
        for error in exc.errors():
            location = ".".join(str(part) for part in error.get("loc", ()))
            fields.append(
                {
                    "field": location,
                    "message": error.get("msg", "Invalid value."),
                    "type": error.get("type", "value_error"),
                }
            )
        return _error_response(
            request=request,
            status_code=422,
            code="VALIDATION_ERROR",
            message="The request contains invalid fields.",
            details={"fields": fields},
        )

    @application.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        code = {
            404: "NOT_FOUND",
            405: "METHOD_NOT_ALLOWED",
            401: "AUTH_TOKEN_INVALID",
            403: "AUTH_FORBIDDEN",
        }.get(exc.status_code, "HTTP_ERROR")
        message = exc.detail if isinstance(exc.detail, str) else "Request failed."
        return _error_response(
            request=request,
            status_code=exc.status_code,
            code=code,
            message=message,
        )

    application.include_router(health.router, prefix=settings.api_v1_prefix)
    application.include_router(auth.router, prefix=settings.api_v1_prefix)
    application.include_router(users.router, prefix=settings.api_v1_prefix)
    application.include_router(devices.router, prefix=settings.api_v1_prefix)
    application.include_router(geofences.router, prefix=settings.api_v1_prefix)
    application.include_router(classes.router, prefix=settings.api_v1_prefix)
    application.include_router(sessions.router, prefix=settings.api_v1_prefix)
    application.include_router(attendance.router, prefix=settings.api_v1_prefix)
    application.include_router(reports.router, prefix=settings.api_v1_prefix)
    application.include_router(admin.router, prefix=settings.api_v1_prefix)
    application.include_router(audit_logs.router, prefix=settings.api_v1_prefix)

    @application.get("/", tags=["meta"])
    def root() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "health": f"{settings.api_v1_prefix}/health",
            "ready": f"{settings.api_v1_prefix}/ready",
        }

    return application


app = create_app()
