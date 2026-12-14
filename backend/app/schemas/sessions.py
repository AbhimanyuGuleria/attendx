from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import AttendanceStatus, SessionStatus


class SessionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    class_id: uuid.UUID
    title: str | None = Field(default=None, max_length=120)
    starts_at: datetime
    ends_at: datetime

    @field_validator("title", mode="before")
    @classmethod
    def strip_title(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @field_validator("starts_at", "ends_at", mode="after")
    @classmethod
    def normalize_to_utc(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)

    @model_validator(mode="after")
    def validate_time_order(self) -> SessionCreateRequest:
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        return self


class SessionClassBrief(BaseModel):
    id: uuid.UUID
    code: str
    name: str


class SessionFacultyBrief(BaseModel):
    id: uuid.UUID
    full_name: str


class SessionItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: uuid.UUID
    class_: SessionClassBrief = Field(alias="class")
    faculty: SessionFacultyBrief
    title: str | None
    starts_at: datetime
    ends_at: datetime
    status: SessionStatus
    latitude: float
    longitude: float
    radius_m: int
    opened_at: datetime | None
    closed_at: datetime | None
    cancelled_at: datetime | None


class ActiveSessionItem(SessionItem):
    my_attendance_status: AttendanceStatus | None
    server_time: datetime
