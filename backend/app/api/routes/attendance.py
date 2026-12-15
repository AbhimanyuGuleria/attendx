from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, require_roles
from app.core.config import settings
from app.core.errors import error_body
from app.core.rate_limit import enforce_rate_limit
from app.db.session import get_db
from app.models.enums import UserRole
from app.schemas.attendance import CheckInRequest, CheckInResponse
from app.services.attendance import check_in

router = APIRouter(prefix="/attendance", tags=["attendance"])


@router.post(
    "/check-in",
    response_model=CheckInResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a device-bound GPS check-in",
    responses={
        202: {
            "model": CheckInResponse,
            "description": "Saved for faculty review",
        },
        409: {"description": "Duplicate attendance or reused request ID"},
        422: {"description": "Rejected by a business validation rule"},
    },
)
def check_in_endpoint(
    payload: CheckInRequest,
    request: Request,
    response: Response,
    x_installation_id: Annotated[
        str | None, Header(alias="X-Installation-Id")
    ] = None,
    context: AuthContext = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
) -> CheckInResponse | JSONResponse:
    enforce_rate_limit(
        scope="attendance.checkin.user",
        key=str(context.user.id),
        limit=settings.check_in_rate_limit_per_minute,
        window_seconds=60,
    )

    result = check_in(
        db,
        payload,
        actor=context.user,
        claims=context.claims,
        installation_id=x_installation_id,
        request=request,
    )
    db.commit()

    if result.error is not None:
        return JSONResponse(
            status_code=result.status_code,
            content=error_body(
                code=result.error.code,
                message=result.error.message,
                request_id=getattr(request.state, "request_id", "unknown"),
                details=result.error.details,
            ),
        )

    response.status_code = result.status_code
    assert result.response is not None
    return result.response
