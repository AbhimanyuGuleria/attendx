from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class AuditActorBrief(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str


class AuditLogItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: int
    actor: AuditActorBrief | None = None
    actor_id: uuid.UUID | None = None
    action: str
    entity_type: str
    entity_id: uuid.UUID | None = None
    request_id: uuid.UUID | None = None
    details: dict[str, Any] = Field(default_factory=dict)
    ip_address: str | None = None
    user_agent: str | None = None
    created_at: datetime
