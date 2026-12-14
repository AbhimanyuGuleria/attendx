from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Uuid,
    desc,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import SessionStatus
from app.models.types import GeographyPoint, enum_type


class Session(Base):
    __tablename__ = "sessions"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="time_order"),
        CheckConstraint("radius_m_snapshot BETWEEN 5 AND 500", name="radius_range"),
        CheckConstraint(
            "status <> 'OPEN' OR opened_at IS NOT NULL", name="open_timestamp"
        ),
        CheckConstraint(
            "status <> 'CLOSED' OR (opened_at IS NOT NULL AND closed_at IS NOT NULL)",
            name="closed_timestamps",
        ),
        CheckConstraint(
            "status <> 'CANCELLED' OR cancelled_at IS NOT NULL", name="cancelled_timestamp"
        ),
        CheckConstraint(
            "status <> 'SCHEDULED' OR (opened_at IS NULL AND closed_at IS NULL "
            "AND cancelled_at IS NULL)",
            name="scheduled_timestamps",
        ),
        Index("ix_sessions_class_starts", "class_id", desc("starts_at")),
        Index("ix_sessions_faculty_starts", "faculty_id", desc("starts_at")),
        Index("ix_sessions_status_window", "status", "starts_at", "ends_at"),
        Index(
            "uq_sessions_open_class",
            "class_id",
            unique=True,
            postgresql_where=text("status = 'OPEN'"),
            sqlite_where=text("status = 'OPEN'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    class_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classes.id", ondelete="RESTRICT"), nullable=False
    )
    faculty_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    geofence_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("geofences.id", ondelete="RESTRICT"), nullable=False
    )
    title: Mapped[str | None] = mapped_column(String(120))
    center_snapshot: Mapped[object] = mapped_column(GeographyPoint, nullable=False)
    radius_m_snapshot: Mapped[int] = mapped_column(Integer, nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[SessionStatus] = mapped_column(
        enum_type(SessionStatus, "session_status"),
        nullable=False,
        default=SessionStatus.SCHEDULED,
        server_default=SessionStatus.SCHEDULED.value,
    )
    opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
