from __future__ import annotations

from enum import StrEnum


class UserRole(StrEnum):
    STUDENT = "STUDENT"
    FACULTY = "FACULTY"
    ADMIN = "ADMIN"


class EnrollmentStatus(StrEnum):
    ACTIVE = "ACTIVE"
    DROPPED = "DROPPED"


class SessionStatus(StrEnum):
    SCHEDULED = "SCHEDULED"
    OPEN = "OPEN"
    CLOSED = "CLOSED"
    CANCELLED = "CANCELLED"


class AttemptDecision(StrEnum):
    ACCEPTED = "ACCEPTED"
    FLAGGED = "FLAGGED"
    REJECTED = "REJECTED"


class AttendanceStatus(StrEnum):
    GPS_VERIFIED = "GPS_VERIFIED"
    MANUAL_VERIFIED = "MANUAL_VERIFIED"
    FLAGGED_FOR_REVIEW = "FLAGGED_FOR_REVIEW"
    REJECTED = "REJECTED"


class AttendanceMethod(StrEnum):
    GPS = "GPS"
    MANUAL = "MANUAL"


class ManualReasonCode(StrEnum):
    BATTERY_DEAD = "BATTERY_DEAD"
    GPS_UNAVAILABLE = "GPS_UNAVAILABLE"
    NO_INTERNET = "NO_INTERNET"
    DEVICE_PROBLEM = "DEVICE_PROBLEM"
    OTHER = "OTHER"


REFRESH_REVOKED_REASONS = (
    "LOGOUT",
    "ROTATED",
    "REUSED",
    "PASSWORD_CHANGED",
    "DEVICE_REVOKED",
    "ADMIN_REVOKED",
    "EXPIRED",
)
