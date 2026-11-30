from __future__ import annotations

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.core.exceptions import NotFoundException
from app.core.security.jwt import AccessTokenSettings
from app.db.session import get_db_session
from app.main import create_app
from app.modules.identity.auth_config import AuthenticationSettings
from app.modules.identity.dependencies import get_current_user
from app.modules.identity.schemas import CurrentUserResponse
from app.modules.notifications import router as notifications_router
from app.modules.notifications.schemas import (
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationRead,
    UnreadCountResponse,
)

ACCESS_SETTINGS = AccessTokenSettings(
    signing_key=b"k" * 32,
    issuer="scms-test",
    audience="scms-api",
)
AUTH_SETTINGS = AuthenticationSettings(
    access_tokens=ACCESS_SETTINGS,
    allowed_origins=frozenset({"https://scms.example"}),
    cookie_secure=True,
)


class _FakeReadiness:
    def dispose(self) -> None:
        pass

    def is_ready(self) -> bool:
        return True


def _student() -> CurrentUserResponse:
    return CurrentUserResponse(
        id=11,
        email="student@scms.example.com",
        full_name="Sinh viên Demo",
        global_role="STUDENT",
        status="ACTIVE",
    )


def _app():
    app = create_app(
        lambda: _FakeReadiness(),
        lambda: None,
        lambda: AUTH_SETTINGS,
    )
    app.dependency_overrides[get_db_session] = lambda: object()
    app.dependency_overrides[get_current_user] = _student
    return app


def test_notifications_endpoints_list_read_and_idor(monkeypatch) -> None:
    now = datetime(2026, 11, 29, 14, 0, tzinfo=UTC)
    sample = NotificationRead(
        id=5,
        type="TASK_ASSIGNED",
        resource_type="event_task",
        resource_id=9,
        safe_summary="Bạn được giao công việc mới.",
        read_at=None,
        created_at=now,
    )

    monkeypatch.setattr(
        notifications_router,
        "list_my_notifications",
        lambda user, session, **kw: NotificationListResponse(
            items=[sample],
            page=kw["page"],
            page_size=kw["page_size"],
            total=1,
            unread_count=1,
        ),
    )
    monkeypatch.setattr(
        notifications_router,
        "get_my_unread_count",
        lambda user, session: UnreadCountResponse(unread_count=1),
    )
    monkeypatch.setattr(
        notifications_router,
        "mark_all_notifications_read",
        lambda user, session: MarkAllReadResponse(updated_count=1),
    )

    def _read_one(notif_id: int, user: CurrentUserResponse, session):
        if notif_id != 5:
            raise NotFoundException("Không tìm thấy thông báo.")
        return sample.model_copy(update={"read_at": now})

    monkeypatch.setattr(notifications_router, "mark_notification_read", _read_one)

    with TestClient(_app()) as client:
        listed = client.get("/api/v1/notifications")
        assert listed.status_code == 200
        assert listed.json()["unread_count"] == 1
        assert listed.json()["items"][0]["id"] == 5

        count_res = client.get("/api/v1/notifications/unread-count")
        assert count_res.status_code == 200
        assert count_res.json()["unread_count"] == 1

        read_ok = client.patch("/api/v1/notifications/5/read")
        assert read_ok.status_code == 200
        assert read_ok.json()["read_at"] is not None

        read_missing = client.patch("/api/v1/notifications/999/read")
        assert read_missing.status_code == 404
        assert read_missing.json()["error_code"] == "NOT_FOUND"

        read_all = client.patch("/api/v1/notifications/read-all")
        assert read_all.status_code == 200
        assert read_all.json()["updated_count"] == 1
