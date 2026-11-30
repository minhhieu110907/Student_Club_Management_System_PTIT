from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.core.security.jwt import AccessTokenSettings
from app.db.session import get_db_session
from app.main import create_app
from app.modules.audit import router as audit_router
from app.modules.audit.schemas import AuditLogListResponse, AuditLogResponse
from app.modules.clubs import router as clubs_router
from app.modules.clubs.schemas import (
    AdminClubListResponse,
    AdminOverviewResponse,
    ClubMemberSummary,
    ClubSummary,
    MembershipResponse,
)
from app.modules.events import router as events_router
from app.modules.events.schemas import EventResponse
from app.modules.identity.auth_config import AuthenticationSettings
from app.modules.identity.dependencies import get_current_user
from app.modules.identity.schemas import CurrentUserResponse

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
        id=7,
        email="student@scms.example.com",
        full_name="Sinh viên Demo",
        global_role="STUDENT",
        status="ACTIVE",
    )


def _admin() -> CurrentUserResponse:
    return CurrentUserResponse(
        id=1,
        email="admin@scms.example.com",
        full_name="Quản trị viên Demo",
        global_role="ADMIN",
        status="ACTIVE",
    )


def _app(user: CurrentUserResponse):
    app = create_app(
        lambda: _FakeReadiness(),
        lambda: None,
        lambda: AUTH_SETTINGS,
    )
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_db_session] = lambda: SimpleNamespace()
    return app


def test_student_forbidden_on_admin_endpoints() -> None:
    app = _app(_student())
    with TestClient(app) as client:
        assert client.get("/api/v1/admin/overview").status_code == 403
        assert client.get("/api/v1/admin/clubs").status_code == 403
        assert client.post("/api/v1/admin/clubs/1/suspend").status_code == 403
        assert client.post("/api/v1/admin/clubs/1/reactivate").status_code == 403
        assert client.get("/api/v1/admin/audit-logs").status_code == 403


def test_admin_overview_clubs_lifecycle_and_audit_logs(monkeypatch) -> None:
    now = datetime.now(UTC)
    club = ClubSummary(
        id=3,
        name="Câu lạc bộ Robotics",
        category="Công nghệ",
        description="Mô tả",
        status="SUSPENDED",
        created_at=now,
    )
    monkeypatch.setattr(
        clubs_router,
        "get_admin_overview",
        lambda _u, _s: AdminOverviewResponse(
            active_clubs=8,
            suspended_clubs=2,
            pending_club_requests=1,
            total_users=18,
            upcoming_published_events=6,
        ),
    )
    monkeypatch.setattr(
        clubs_router,
        "list_admin_clubs",
        lambda _u, _s, **_kw: AdminClubListResponse(items=[club], total=1, page=1, page_size=20),
    )
    monkeypatch.setattr(clubs_router, "suspend_club", lambda _id, _u, _s: club)
    monkeypatch.setattr(
        clubs_router,
        "reactivate_club",
        lambda _id, _u, _s: club.model_copy(update={"status": "ACTIVE"}),
    )
    monkeypatch.setattr(clubs_router, "notify_club_status_changed", lambda *_a, **_kw: None)
    monkeypatch.setattr(
        audit_router,
        "list_audit_logs",
        lambda _u, _s, **_kw: AuditLogListResponse(
            items=[
                AuditLogResponse(
                    id=10,
                    actor_user_id=1,
                    actor_name="Quản trị viên Demo",
                    club_id=3,
                    club_name="Câu lạc bộ Robotics",
                    action="CLUB_SUSPENDED",
                    resource_type="club",
                    resource_id=3,
                    request_id="req-123",
                    safe_changes={"status": "SUSPENDED"},
                    created_at=now,
                )
            ],
            total=1,
            page=1,
            page_size=20,
        ),
    )

    app = _app(_admin())
    with TestClient(app) as client:
        ov = client.get("/api/v1/admin/overview")
        assert ov.status_code == 200
        assert ov.json()["active_clubs"] == 8

        clubs = client.get("/api/v1/admin/clubs?status=SUSPENDED")
        assert clubs.status_code == 200
        assert clubs.json()["total"] == 1

        susp = client.post("/api/v1/admin/clubs/3/suspend")
        assert susp.status_code == 200
        assert susp.json()["status"] == "SUSPENDED"

        react = client.post("/api/v1/admin/clubs/3/reactivate")
        assert react.status_code == 200
        assert react.json()["status"] == "ACTIVE"

        logs = client.get("/api/v1/admin/audit-logs?action=CLUB_SUSPENDED")
        assert logs.status_code == 200
        assert logs.json()["items"][0]["action"] == "CLUB_SUSPENDED"


def test_manager_complete_event_and_member_actions(monkeypatch) -> None:
    now = datetime.now(UTC)
    completed_event = EventResponse(
        id=9,
        club_id=3,
        club_name="Câu lạc bộ Robotics",
        created_by=7,
        title="Sự kiện mẫu",
        description="Mô tả",
        location="Hội trường A1",
        status="COMPLETED",
        visibility="PUBLIC_STUDENTS",
        starts_at=now - timedelta(hours=3),
        ends_at=now - timedelta(hours=1),
        registration_opens_at=now - timedelta(days=5),
        registration_closes_at=now - timedelta(days=1),
        cancellation_deadline_at=now - timedelta(days=2),
        capacity=20,
        registration_count=5,
        is_registered=False,
        version=2,
        published_at=now - timedelta(days=6),
        cancelled_at=None,
        cancellation_reason=None,
        created_at=now - timedelta(days=7),
        updated_at=now,
    )
    monkeypatch.setattr(events_router, "complete_event", lambda _id, _u, _s: completed_event)
    monkeypatch.setattr(
        clubs_router,
        "update_member_role",
        lambda _cid, _mid, _p, _u, _s: (
            ClubMemberSummary(
                membership_id=12,
                user_id=9,
                full_name="Nguyễn Văn B",
                role="MANAGER",
                status="ACTIVE",
                joined_at=now,
            ),
            "Câu lạc bộ Robotics",
        ),
    )
    monkeypatch.setattr(
        clubs_router,
        "remove_club_member",
        lambda _cid, _mid, _u, _s: (
            MembershipResponse(
                id=12,
                club=ClubSummary(
                    id=3,
                    name="Câu lạc bộ Robotics",
                    category="Công nghệ",
                    description="Mô tả",
                    status="ACTIVE",
                    created_at=now,
                ),
                source_application_id=4,
                role="MEMBER",
                status="REMOVED",
                joined_at=now - timedelta(days=10),
                ended_at=now,
            ),
            9,
        ),
    )
    monkeypatch.setattr(clubs_router, "notify_member_role_changed", lambda *_a, **_kw: None)
    monkeypatch.setattr(clubs_router, "notify_member_removed", lambda *_a, **_kw: None)

    app = _app(_student())
    with TestClient(app) as client:
        comp = client.post("/api/v1/events/9/complete")
        assert comp.status_code == 200
        assert comp.json()["status"] == "COMPLETED"

        role_resp = client.post(
            "/api/v1/clubs/3/members/12/role",
            json={"role": "MANAGER"},
        )
        assert role_resp.status_code == 200
        assert role_resp.json()["role"] == "MANAGER"

        rem_resp = client.post("/api/v1/clubs/3/members/12/remove")
        assert rem_resp.status_code == 200
        assert rem_resp.json()["status"] == "REMOVED"
