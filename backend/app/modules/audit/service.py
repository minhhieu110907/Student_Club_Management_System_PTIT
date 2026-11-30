from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError
from app.core.request_context import get_request_id
from app.modules.audit.models import AuditLog
from app.modules.audit.schemas import AuditLogListResponse, AuditLogResponse
from app.modules.clubs.models import Club
from app.modules.identity.models import User
from app.modules.identity.schemas import CurrentUserResponse


def _utc_now_naive() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def record_audit_log(
    session: Session,
    *,
    actor_user_id: int | None,
    club_id: int | None,
    action: str,
    resource_type: str,
    resource_id: int,
    safe_changes: dict[str, Any] | None = None,
) -> AuditLog:
    """Append an audit log row inside the active business transaction."""
    now = _utc_now_naive()
    entry = AuditLog(
        actor_user_id=actor_user_id,
        club_id=club_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        request_id=(get_request_id() or "system")[:64],
        safe_changes=safe_changes,
        created_at=now,
        purge_after=now + timedelta(days=180),
    )
    session.add(entry)
    session.flush([entry])
    return entry


def list_audit_logs(
    user: CurrentUserResponse,
    session: Session,
    *,
    action: str | None = None,
    club_id: int | None = None,
    page: int = 1,
    page_size: int = 20,
) -> AuditLogListResponse:
    """List audit logs for system administrators with bounded pagination."""
    if user.global_role != "ADMIN":
        raise ForbiddenError("Only system admins can view audit logs")

    filters = []
    if action and action.strip():
        filters.append(AuditLog.action == action.strip())
    if club_id is not None:
        filters.append(AuditLog.club_id == club_id)

    total = int(session.scalar(select(func.count()).select_from(AuditLog).where(*filters)) or 0)
    stmt = (
        select(AuditLog, User.full_name, Club.name)
        .outerjoin(User, User.id == AuditLog.actor_user_id)
        .outerjoin(Club, Club.id == AuditLog.club_id)
        .where(*filters)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    rows = session.execute(stmt).all()
    return AuditLogListResponse(
        items=[
            AuditLogResponse(
                id=entry.id,
                actor_user_id=entry.actor_user_id,
                actor_name=actor_name,
                club_id=entry.club_id,
                club_name=club_name,
                action=entry.action,
                resource_type=entry.resource_type,
                resource_id=entry.resource_id,
                request_id=entry.request_id,
                safe_changes=entry.safe_changes,
                created_at=_as_utc(entry.created_at),
            )
            for entry, actor_name, club_name in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
    )
