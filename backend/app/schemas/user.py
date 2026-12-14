from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.enums import UserRole


class UserCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)
    role: UserRole
    roll_number: str | None = Field(default=None, max_length=40)
    employee_id: str | None = Field(default=None, max_length=40)
    department: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, max_length=20)


class UserUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=20)
    department: str | None = Field(default=None, max_length=80)
    roll_number: str | None = Field(default=None, max_length=40)
    employee_id: str | None = Field(default=None, max_length=40)
    role: UserRole | None = None


class UserSummaryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    role: UserRole
    roll_number: str | None = None
    employee_id: str | None = None
    department: str | None = None
    phone: str | None = None
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime


class TemporaryPasswordResponse(BaseModel):
    temporary_password: str
    message: str = (
        "Share this password once over a secure channel. It is not shown again."
    )
