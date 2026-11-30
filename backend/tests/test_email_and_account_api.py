from __future__ import annotations

from datetime import UTC, datetime

from fastapi import BackgroundTasks
from fastapi.testclient import TestClient

from app.core.email import (
    InMemoryEmailTransport,
    build_email_settings,
    dispatch_email_background,
)
from app.core.email_templates import (
    club_request_decision_email,
    club_status_changed_email,
    event_cancelled_email,
    event_registration_email,
    member_removed_email,
    member_role_changed_email,
    membership_decision_email,
    password_changed_email,
    registration_welcome_email,
    task_assigned_email,
)
from app.core.security.jwt import AccessTokenSettings
from app.core.security.tokens import OpaqueRefreshToken
from app.db.session import get_db_session
from app.main import create_app
from app.modules.identity import router as auth_router
from app.modules.identity.auth_config import AuthenticationSettings
from app.modules.identity.dependencies import get_current_user
from app.modules.identity.schemas import CurrentUserResponse, RegisteredUserResponse
from app.modules.identity.service import IssuedSession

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


def _app():
    app = create_app(
        lambda: _FakeReadiness(),
        lambda: None,
        lambda: AUTH_SETTINGS,
    )
    app.dependency_overrides[get_db_session] = lambda: object()
    app.dependency_overrides[get_current_user] = _student
    return app


def test_email_templates_render_all_6_approved_events() -> None:
    dt = datetime(2026, 12, 13, 10, 23, tzinfo=UTC)

    pw = password_changed_email(full_name="Minh Hiếu")
    assert "đổi mật khẩu" in pw.subject.lower()
    assert "Minh Hiếu" in pw.text

    cr_ok = club_request_decision_email(
        full_name="Minh Hiếu", club_name="CLB Robotics", approved=True
    )
    assert "CLB Robotics" in cr_ok.subject
    assert "PHÊ DUYỆT" in cr_ok.text

    cr_no = club_request_decision_email(
        full_name="Minh Hiếu", club_name="CLB Robotics", approved=False, reason="Thiếu kế hoạch"
    )
    assert "từ chối" in cr_no.subject.lower()
    assert "Thiếu kế hoạch" in cr_no.text

    mb = membership_decision_email(full_name="Sinh viên", club_name="CLB Robotics", approved=True)
    assert "CLB Robotics" in mb.subject

    reg = event_registration_email(
        full_name="Sinh viên",
        event_title="Ngày hội Robotics",
        starts_at=dt,
        location="Hội trường A1",
        registered=True,
    )
    assert "17:23 13/12/2026 (UTC+7)" in reg.text
    assert "Hội trường A1" in reg.text

    cancel = event_cancelled_email(
        full_name="Sinh viên",
        event_title="Ngày hội Robotics",
        starts_at=dt,
        reason="Thời tiết xấu",
    )
    assert "Thời tiết xấu" in cancel.text

    task = task_assigned_email(
        full_name="Sinh viên",
        task_title="Chuẩn bị bàn check-in",
        event_title="Ngày hội Robotics",
        due_at=dt,
    )
    assert "Chuẩn bị bàn check-in" in task.subject
    assert "17:23 13/12/2026 (UTC+7)" in task.text


def test_email_settings_and_background_dispatch() -> None:
    disabled = build_email_settings({})
    assert disabled.enabled is False

    transport = InMemoryEmailTransport()
    bg = BackgroundTasks()
    dispatch_email_background(
        bg,
        recipient="student@scms.example.com",
        email=password_changed_email(full_name="Demo"),
        transport=transport,
    )
    assert len(bg.tasks) == 1
    bg.tasks[0].func(*bg.tasks[0].args, **bg.tasks[0].kwargs)
    assert len(transport.sent) == 1
    assert transport.sent[0][0] == "student@scms.example.com"


def test_patch_me_and_change_password_api(monkeypatch) -> None:
    captured_emails: list[tuple[str, str]] = []

    monkeypatch.setattr(
        auth_router,
        "update_user_profile",
        lambda user_id, req, session: CurrentUserResponse(
            id=user_id,
            email="student@scms.example.com",
            full_name=req.full_name,
            global_role="STUDENT",
            status="ACTIVE",
        ),
    )
    monkeypatch.setattr(
        auth_router,
        "change_user_password",
        lambda user_id, req, session, settings: IssuedSession(
            access_token="new-access-token",
            refresh_token=OpaqueRefreshToken(b"r" * 32),
        ),
    )
    monkeypatch.setattr(
        auth_router,
        "dispatch_email_background",
        lambda bg, *, recipient, email, transport=None: captured_emails.append(
            (recipient, email.subject)
        ),
    )

    with TestClient(_app()) as client:
        patch_res = client.patch("/api/v1/auth/me", json={"full_name": "Nguyễn Minh Hiếu"})
        assert patch_res.status_code == 200
        assert patch_res.json()["full_name"] == "Nguyễn Minh Hiếu"

        cp_res = client.post(
            "/api/v1/auth/change-password",
            headers={"origin": "https://scms.example"},
            json={
                "current_password": "OldPassword123!",
                "new_password": "NewPassword123!",
            },
        )
        assert cp_res.status_code == 200
        assert cp_res.json()["access_token"] == "new-access-token"
        assert "scms_refresh_token" in cp_res.cookies
        assert captured_emails == [
            ("student@scms.example.com", "[SCMS] Thông báo đổi mật khẩu thành công")
        ]


def test_registration_and_lifecycle_email_templates_and_register_dispatch(monkeypatch) -> None:
    welcome = registration_welcome_email(full_name="Nguyễn Minh Hiếu")
    assert "Chào mừng" in welcome.subject
    assert "Nguyễn Minh Hiếu" in welcome.text

    susp = club_status_changed_email(
        full_name="Hoàng Quốc Bảo", club_name="CLB Robotics", suspended=True
    )
    assert "tạm ngưng" in susp.subject
    react = club_status_changed_email(
        full_name="Hoàng Quốc Bảo", club_name="CLB Robotics", suspended=False
    )
    assert "kích hoạt lại" in react.subject

    role_mail = member_role_changed_email(
        full_name="Nguyễn Minh Hiếu", club_name="CLB Robotics", new_role="MANAGER"
    )
    assert "Quản lý câu lạc bộ" in role_mail.text

    removed_mail = member_removed_email(full_name="Nguyễn Minh Hiếu", club_name="CLB Robotics")
    assert "CLB Robotics" in removed_mail.text

    captured: list[tuple[str, str]] = []
    monkeypatch.setattr(
        auth_router,
        "register_user",
        lambda req, session: RegisteredUserResponse(
            id=99,
            email=req.email,
            full_name=req.full_name,
            global_role="STUDENT",
            status="ACTIVE",
            created_at=datetime.now(UTC),
        ),
    )
    monkeypatch.setattr(
        auth_router,
        "dispatch_email_background",
        lambda bg, *, recipient, email, transport=None: captured.append((recipient, email.subject)),
    )
    with TestClient(_app()) as client:
        res = client.post(
            "/api/v1/auth/register",
            json={
                "email": "newstudent@example.edu.vn",
                "full_name": "Sinh viên Mới",
                "password": "StrongPassword123!",
            },
        )
        assert res.status_code == 201
        assert captured == [
            (
                "newstudent@example.edu.vn",
                "[SCMS] Chào mừng bạn đăng ký tài khoản thành công",
            )
        ]
