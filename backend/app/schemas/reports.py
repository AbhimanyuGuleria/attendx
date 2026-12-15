from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel

from app.models.enums import AttemptDecision
from app.schemas.attendance import AttemptStudent


class SummaryCounts(BaseModel):
    total_sessions: int
    present: int
    absent: int
    percentage: float


class StudentSummarySubject(SummaryCounts):
    class_id: uuid.UUID
    class_code: str
    subject: str


class StudentSummaryResponse(BaseModel):
    overall: SummaryCounts
    subjects: list[StudentSummarySubject]


class ReportClassBrief(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    subject: str


class ClassReportStudent(BaseModel):
    student_id: uuid.UUID
    roll_number: str | None
    full_name: str
    total_sessions: int
    present: int
    absent: int
    flagged: int
    rejected: int
    percentage: float


class ClassReportResponse(BaseModel):
    class_: ReportClassBrief
    from_date: date | None = None
    to_date: date | None = None
    total_sessions: int
    students: list[ClassReportStudent]


class StudentReportStudent(BaseModel):
    id: uuid.UUID
    roll_number: str | None
    full_name: str


class StudentReportResponse(BaseModel):
    student: StudentReportStudent
    from_date: date | None = None
    to_date: date | None = None
    overall: SummaryCounts
    subjects: list[StudentSummarySubject]


class AdminUserCounts(BaseModel):
    total: int
    active: int
    inactive: int
    students: int
    faculty: int
    admins: int


class AdminClassCounts(BaseModel):
    total: int
    active: int
    inactive: int


class AdminDeviceCounts(BaseModel):
    total: int
    active: int
    revoked: int


class AdminSessionCounts(BaseModel):
    total: int
    active_now: int
    scheduled: int
    open: int
    closed: int
    cancelled: int


class AdminAttendanceCounts(BaseModel):
    total: int
    gps_verified: int
    manual_verified: int
    flagged: int
    rejected: int


class AdminAttemptCounts(BaseModel):
    total: int
    accepted: int
    flagged: int
    rejected: int
    suspicious: int


class AdminOverviewResponse(BaseModel):
    users: AdminUserCounts
    classes: AdminClassCounts
    devices: AdminDeviceCounts
    sessions: AdminSessionCounts
    attendance: AdminAttendanceCounts
    attempts: AdminAttemptCounts


class SuspiciousAttemptItem(BaseModel):
    attempt_id: uuid.UUID
    session_id: uuid.UUID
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
