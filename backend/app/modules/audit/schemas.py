from datetime import datetime
from typing import Any

from pydantic import BaseModel


class AuditLogResponse(BaseModel):
    id: int
    actor_user_id: int | None
    actor_name: str | None
    club_id: int | None
    club_name: str | None
    action: str
    resource_type: str
    resource_id: int
    request_id: str
    safe_changes: dict[str, Any] | list[Any] | None = None
    created_at: datetime


class AuditLogListResponse(BaseModel):
    items: list[AuditLogResponse]
    total: int
    page: int
    page_size: int
