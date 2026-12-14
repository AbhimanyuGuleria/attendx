from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CHAR,
    REAL,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    Text,
    UniqueConstraint,
    Uuid,
    desc,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import (
    AttemptDecision,
    AttendanceMethod,
    AttendanceStatus,
    ManualReasonCode,
)
from app.models.types import (
    GeographyPoint,
    IPAddressType,
    JSONType,
    enum_type,
)


class AttendanceAttempt(Base):
    """Append-only evidence for every business-level GPS check-in request."""

    __tablename__ = "attendance_attempts"
    __table_args__ = (
        UniqueConstraint("request_id", name="uq_attendance_attempts_request_id"),
        CheckConstraint("latitude BETWEEN -90 AND 90", name="latitude_range"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="longitude_range"),
        CheckConstraint(
            "accuracy_m > 0 AND accuracy_m <= 10000", name="accuracy_range"
        ),
        CheckConstraint("distance_m IS NULL OR distance_m >= 0", name="distance_nonnegative"),
        CheckConstraint(
            "risk_score IS NULL OR risk_score BETWEEN 0 AND 100", name="risk_score_range"
        ),
        Index("ix_attempts_session_student", "session_id", "student_id"),
        Index("ix_attempts_student_submitted", "student_id", desc("submitted_at")),
        Index("ix_attempts_decision_submitted", "decision", desc("submitted_at")),
        Index("ix_attempts_session_decision", "session_id", "decision"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    request_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False, unique=True)
    payload_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sessions.id", ondelete="RESTRICT"), nullable=False
    )
    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="RESTRICT"), nullable=False
    )
    latitude: Mapped[float] = mapped_column(nullable=False)
    longitude: Mapped[float] = mapped_column(nullable=False)
    location_point: Mapped[object] = mapped_column(GeographyPoint, nullable=False)
    accuracy_m: Mapped[float] = mapped_column(REAL, nullable=False)
    location_timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    distance_m: Mapped[float | None] = mapped_column()
    decision: Mapped[AttemptDecision] = mapped_column(
        enum_type(AttemptDecision, "attempt_decision"), nullable=False
    )
    risk_score: Mapped[int | None] = mapped_column(SmallInteger)
    reasons: Mapped[list[str]] = mapped_column(
        JSONType, nullable=False, default=list, server_default=text("'[]'")
    )
    signals: Mapped[dict[str, object]] = mapped_column(
        JSONType, nullable=False, default=dict, server_default=text("'{}'")
    )
    ip_address: Mapped[str | None] = mapped_column(IPAddressType)
    user_agent: Mapped[str | None] = mapped_column(Text)


class Attendance(Base):
    __tablename__ = "attendance"
    __table_args__ = (
        UniqueConstraint("session_id", "student_id", name="uq_attendance_session_student"),
        CheckConstraint("method <> 'GPS' OR attempt_id IS NOT NULL", name="gps_attempt"),
        CheckConstraint("method <> 'MANUAL' OR attempt_id IS NULL", name="manual_attempt"),
        CheckConstraint(
            "method <> 'MANUAL' OR manual_reason_code IS NOT NULL", name="manual_reason"
        ),
        CheckConstraint(
            "manual_reason_code IS NULL OR method = 'MANUAL'", name="manual_reason_method"
        ),
        CheckConstraint(
            "manual_reason_note IS NULL OR method = 'MANUAL'", name="manual_note_method"
        ),
        CheckConstraint(
            "status <> 'GPS_VERIFIED' OR (method = 'GPS' AND verified_by IS NULL)",
            name="gps_verified_shape",
        ),
        CheckConstraint(
            "status <> 'FLAGGED_FOR_REVIEW' OR "
            "(method = 'GPS' AND attempt_id IS NOT NULL AND verified_by IS NULL)",
            name="flagged_shape",
        ),
        CheckConstraint(
            "status <> 'MANUAL_VERIFIED' OR verified_by IS NOT NULL", name="manual_verified_by"
        ),
        CheckConstraint(
            "status <> 'MANUAL_VERIFIED' OR method <> 'MANUAL' "
            "OR manual_reason_code IS NOT NULL",
            name="manual_verified_reason",
        ),
        CheckConstraint(
            "status <> 'MANUAL_VERIFIED' OR method <> 'GPS' OR review_note IS NOT NULL",
            name="gps_override_note",
        ),
        CheckConstraint(
            "status <> 'REJECTED' OR (verified_by IS NOT NULL AND review_note IS NOT NULL)",
            name="rejected_shape",
        ),
        CheckConstraint(
            "manual_reason_code IS NULL OR manual_reason_code <> 'OTHER' "
            "OR (manual_reason_note IS NOT NULL AND length(trim(manual_reason_note)) > 0)",
            name="other_reason_note",
        ),
        CheckConstraint(
            "review_note IS NULL OR length(trim(review_note)) > 0", name="review_note_not_blank"
        ),
        Index("ix_attendance_session_status", "session_id", "status"),
        Index("ix_attendance_student_recorded", "student_id", desc("recorded_at")),
        Index("ix_attendance_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sessions.id", ondelete="RESTRICT"), nullable=False
    )
    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    attempt_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("attendance_attempts.id", ondelete="RESTRICT")
    )
    status: Mapped[AttendanceStatus] = mapped_column(
        enum_type(AttendanceStatus, "attendance_status"), nullable=False
    )
    method: Mapped[AttendanceMethod] = mapped_column(
        enum_type(AttendanceMethod, "attendance_method"), nullable=False
    )
    verified_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    manual_reason_code: Mapped[ManualReasonCode | None] = mapped_column(
        enum_type(ManualReasonCode, "manual_reason_code")
    )
    manual_reason_note: Mapped[str | None] = mapped_column(Text)
    review_note: Mapped[str | None] = mapped_column(Text)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
