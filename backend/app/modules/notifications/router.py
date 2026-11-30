from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.db.session import get_db_session
from app.modules.identity.dependencies import get_current_user
from app.modules.identity.schemas import CurrentUserResponse
from app.modules.notifications.schemas import (
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationRead,
    UnreadCountResponse,
)
from app.modules.notifications.service import (
    get_my_unread_count,
    list_my_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)

router = APIRouter(prefix="/api/v1/notifications", tags=["notifications"])
CurrentUser = Annotated[CurrentUserResponse, Depends(get_current_user)]
DatabaseSession = Annotated[Session, Depends(get_db_session)]


@router.get("", response_model=NotificationListResponse)
def get_notifications(
    user: CurrentUser,
    session: DatabaseSession,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    unread_only: bool = Query(default=False),
) -> NotificationListResponse:
    return list_my_notifications(
        user,
        session,
        page=page,
        page_size=page_size,
        unread_only=unread_only,
    )


@router.get("/unread-count", response_model=UnreadCountResponse)
def unread_count(user: CurrentUser, session: DatabaseSession) -> UnreadCountResponse:
    return get_my_unread_count(user, session)


@router.patch("/read-all", response_model=MarkAllReadResponse)
def read_all(user: CurrentUser, session: DatabaseSession) -> MarkAllReadResponse:
    return mark_all_notifications_read(user, session)


@router.patch("/{notification_id}/read", response_model=NotificationRead)
def read_one(
    notification_id: Annotated[int, Path(ge=1)],
    user: CurrentUser,
    session: DatabaseSession,
) -> NotificationRead:
    return mark_notification_read(notification_id, user, session)
