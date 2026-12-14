from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.enums import AttendanceStatus, EnrollmentStatus

_CODE_PATTERN = r"^[A-Z0-9][A-Z0-9._/-]*$"


class ClassCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=1, max_length=30, pattern=_CODE_PATTERN)
    name: str = Field(min_length=1, max_length=120)
    subject: str = Field(min_length=1, max_length=120)
    department: str | None = Field(default=None, max_length=80)
    semester: str | None = Field(default=None, max_length=20)
    faculty_id: uuid.UUID
    geofence_id: uuid.UUID

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value: Any) -> Any:
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("name", "subject", mode="before")
    @classmethod
    def strip_required_text(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("must not be blank")
        return value

    @field_validator("department", "semester", mode="before")
    @classmethod
    def strip_optional_text(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip() or None
        return value


class ClassUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str | None = Field(default=None, min_length=1, max_length=30, pattern=_CODE_PATTERN)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    subject: str | None = Field(default=None, min_length=1, max_length=120)
    department: str | None = Field(default=None, max_length=80)
    semester: str | None = Field(default=None, max_length=20)
    faculty_id: uuid.UUID | None = None
    geofence_id: uuid.UUID | None = None
    is_active: bool | None = None

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value: Any) -> Any:
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("name", "subject", mode="before")
    @classmethod
    def strip_required_text(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("must not be blank")
        return value

    @field_validator("department", "semester", mode="before")
    @classmethod
    def strip_optional_text(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> ClassUpdateRequest:
        for field in ("code", "name", "subject", "faculty_id", "geofence_id", "is_active"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} must not be null")
        return self


class FacultyBrief(BaseModel):
    id: uuid.UUID
    full_name: str
    email: EmailStr


class GeofenceBrief(BaseModel):
    id: uuid.UUID
    name: str
    radius_m: int
    is_active: bool


class ClassItem(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    subject: str
    department: str | None
    semester: str | None
    faculty: FacultyBrief
    geofence: GeofenceBrief
    is_active: bool
    created_at: datetime
    updated_at: datetime


class BulkEnrollmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_ids: list[uuid.UUID] = Field(min_length=1, max_length=500)
    status: Literal[EnrollmentStatus.ACTIVE] = EnrollmentStatus.ACTIVE

    @field_validator("student_ids")
    @classmethod
    def deduplicate(cls, value: list[uuid.UUID]) -> list[uuid.UUID]:
        seen: set[uuid.UUID] = set()
        unique: list[uuid.UUID] = []
        for student_id in value:
            if student_id not in seen:
                seen.add(student_id)
                unique.append(student_id)
        return unique


class EnrollmentError(BaseModel):
    student_id: uuid.UUID
    code: str
    message: str


class BulkEnrollmentResponse(BaseModel):
    added: list[uuid.UUID]
    reactivated: list[uuid.UUID]
    skipped: list[uuid.UUID]
    errors: list[EnrollmentError]


class EnrollmentItem(BaseModel):
    class_id: uuid.UUID
    student_id: uuid.UUID
    status: EnrollmentStatus
    enrolled_at: datetime
    dropped_at: datetime | None


class EnrolledStudentItem(BaseModel):
    student_id: uuid.UUID
    full_name: str
    roll_number: str | None
    enrollment_status: EnrollmentStatus
    enrolled_at: datetime
    dropped_at: datetime | None
    attendance_status: AttendanceStatus | None = None
