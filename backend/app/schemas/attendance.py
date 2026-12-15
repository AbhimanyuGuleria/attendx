from __future__ import annotations

import uuid
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    AttemptDecision,
    AttendanceMethod,
    AttendanceStatus,
    ManualReasonCode,
    SessionStatus,
)


class ReviewDecision(StrEnum):
    APPROVE = "APPROVE"
    REJECT = "REJECT"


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


class ManualAttendanceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: uuid.UUID
    student_id: uuid.UUID
    reason_code: ManualReasonCode
    reason_note: str | None = Field(default=None, max_length=500)

    @field_validator("reason_note")
    @classmethod
    def normalize_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def require_other_note(self) -> ManualAttendanceRequest:
        if self.reason_code == ManualReasonCode.OTHER and not self.reason_note:
            raise ValueError("reason_note is required when reason_code is OTHER.")
        return self


class ManualAttendanceResponse(BaseModel):
    attendance_id: uuid.UUID
    status: AttendanceStatus
    method: AttendanceMethod
    verified_by: uuid.UUID
    manual_reason_code: ManualReasonCode
    manual_reason_note: str | None
    recorded_at: datetime


class AttendanceReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: ReviewDecision
    reason: str = Field(min_length=1, max_length=1000)

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("A review note is required.")
        return stripped


class AttendanceReviewResponse(BaseModel):
    attendance_id: uuid.UUID
    status: AttendanceStatus
    method: AttendanceMethod
    verified_by: uuid.UUID
    review_note: str
    updated_at: datetime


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
    attendance_id: uuid.UUID | None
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


class AttendanceHistoryClass(BaseModel):
    id: uuid.UUID
    code: str
    name: str


class AttendanceHistoryStudent(BaseModel):
    id: uuid.UUID
    roll_number: str | None
    full_name: str


class AttendanceHistoryItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    attendance_id: uuid.UUID
    session_id: uuid.UUID
    class_: AttendanceHistoryClass = Field(alias="class")
    student: AttendanceHistoryStudent
    status: AttendanceStatus
    method: AttendanceMethod
    recorded_at: datetime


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
