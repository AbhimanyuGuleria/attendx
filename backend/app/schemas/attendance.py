from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import (
    AttemptDecision,
    AttendanceMethod,
    AttendanceStatus,
    SessionStatus,
)


class CheckInRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: uuid.UUID
    session_id: uuid.UUID
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy_m: float = Field(gt=0, le=10000)
    location_timestamp: datetime
    location_provider: str | None = Field(default=None, max_length=40)
    mock_location: bool
    mock_app_op_enabled: bool | None = None
    developer_options_enabled: bool | None = None
    app_version: str | None = Field(default=None, max_length=40)
    platform: str | None = Field(default=None, max_length=20)

    @field_validator("location_timestamp", mode="after")
    @classmethod
    def normalize_timestamp(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)


class CheckInResponse(BaseModel):
    attempt_id: uuid.UUID
    attendance_id: uuid.UUID
    status: AttendanceStatus
    method: AttendanceMethod
    distance_m: float
    accuracy_m: float
    message: str
    reasons: list[str]
    idempotent_replay: bool


class SessionAttendanceSession(BaseModel):
    id: uuid.UUID
    class_id: uuid.UUID
    status: SessionStatus


class SessionAttendanceCounts(BaseModel):
    enrolled: int
    gps_verified: int
    manual_verified: int
    flagged: int
    absent: int


class SessionAttendanceStudent(BaseModel):
    student_id: uuid.UUID
    roll_number: str | None
    full_name: str
    attendance_status: AttendanceStatus | None
    method: AttendanceMethod | None
    recorded_at: datetime | None


class SessionAttendanceResponse(BaseModel):
    session: SessionAttendanceSession
    counts: SessionAttendanceCounts
    students: list[SessionAttendanceStudent]


class AttemptStudent(BaseModel):
    id: uuid.UUID
    roll_number: str | None
    full_name: str


class SessionAttemptItem(BaseModel):
    attempt_id: uuid.UUID
    student: AttemptStudent
    device_id: uuid.UUID
    decision: AttemptDecision
    reasons: list[str]
    risk_score: int | None
    distance_m: float | None
    accuracy_m: float
    latitude: float
    longitude: float
    location_timestamp: datetime
    submitted_at: datetime
    signals: dict[str, Any]
