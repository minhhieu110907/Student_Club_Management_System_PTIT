"""User-scoped in-app notification service (adapted from RetailOps V1)."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundException
from app.modules.identity.schemas import CurrentUserResponse
from app.modules.notifications.models import Notification
from app.modules.notifications.schemas import (
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationRead,
    UnreadCountResponse,
)

logger = logging.getLogger(__name__)
_RETENTION_DAYS = 90


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _to_schema(item: Notification) -> NotificationRead:
    return NotificationRead(
        id=item.id,
        type=item.type,
        resource_type=item.resource_type,
        resource_id=item.resource_id,
        safe_summary=item.safe_summary,
        read_at=item.read_at,
        created_at=item.created_at,
    )


def create_notifications_safely(
    session: Session,
    *,
    recipient_user_ids: list[int],
    notification_type: str,
    resource_type: str | None,
    resource_id: int | None,
    safe_summary: str,
) -> None:
    """Persist in-app notifications in an isolated transaction without failing the caller."""
    unique_ids = list(dict.fromkeys(uid for uid in recipient_user_ids if uid))
    if not unique_ids:
        return
    now = _utcnow()
    purge_after = now + timedelta(days=_RETENTION_DAYS)
    summary = safe_summary[:500]
    try:
        if session.in_transaction():
            session.rollback()
        with session.begin():
            for uid in unique_ids:
                session.add(
                    Notification(
                        user_id=uid,
                        type=notification_type[:64],
                        resource_type=resource_type[:48] if resource_type else None,
                        resource_id=resource_id,
                        safe_summary=summary,
                        read_at=None,
                        created_at=now,
                        purge_after=purge_after,
                    )
                )
    except Exception as exc:  # pragma: no cover - defensive guard
        logger.warning(
            "in_app_notification_failed",
            extra={"error_type": type(exc).__name__, "type": notification_type},
        )


def list_my_notifications(
    user: CurrentUserResponse,
    session: Session,
    *,
    page: int = 1,
    page_size: int = 20,
    unread_only: bool = False,
) -> NotificationListResponse:
    base_filter = [Notification.user_id == user.id]
    if unread_only:
        base_filter.append(Notification.read_at.is_(None))

    total = int(
        session.scalar(select(func.count()).select_from(Notification).where(*base_filter)) or 0
    )
    unread_count = int(
        session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        )
        or 0
    )
    rows = session.scalars(
        select(Notification)
        .where(*base_filter)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return NotificationListResponse(
        items=[_to_schema(row) for row in rows],
        page=page,
        page_size=page_size,
        total=total,
        unread_count=unread_count,
    )


def get_my_unread_count(user: CurrentUserResponse, session: Session) -> UnreadCountResponse:
    unread_count = int(
        session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        )
        or 0
    )
    return UnreadCountResponse(unread_count=unread_count)


def mark_notification_read(
    notification_id: int,
    user: CurrentUserResponse,
    session: Session,
) -> NotificationRead:
    if session.in_transaction():
        session.rollback()
    with session.begin():
        item = session.scalar(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == user.id,
            )
        )
        if item is None:
            raise NotFoundException("Không tìm thấy thông báo.")
        if item.read_at is None:
            item.read_at = _utcnow()
            session.flush([item])
        return _to_schema(item)


def mark_all_notifications_read(
    user: CurrentUserResponse,
    session: Session,
) -> MarkAllReadResponse:
    if session.in_transaction():
        session.rollback()
    now = _utcnow()
    with session.begin():
        result = session.execute(
            update(Notification)
            .where(Notification.user_id == user.id, Notification.read_at.is_(None))
            .values(read_at=now)
        )
        return MarkAllReadResponse(updated_count=int(result.rowcount or 0))
