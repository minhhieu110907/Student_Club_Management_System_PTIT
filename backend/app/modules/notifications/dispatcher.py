"""In-app notification & background email dispatchers for SCMS domain events."""

from __future__ import annotations

from datetime import datetime

from fastapi import BackgroundTasks
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.email import dispatch_email_background
from app.core.email_templates import (
    club_request_decision_email,
    club_status_changed_email,
    event_cancelled_email,
    event_registration_email,
    member_removed_email,
    member_role_changed_email,
    membership_decision_email,
    task_assigned_email,
)
from app.modules.clubs.models import Club, ClubMembership
from app.modules.events.models import Event, EventRegistration
from app.modules.identity.models import User
from app.modules.notifications.service import create_notifications_safely

_TASK_STATUS_VI = {
    "TODO": "Cần làm",
    "IN_PROGRESS": "Đang làm",
    "DONE": "Đã hoàn thành",
}


def _active_club_manager_ids(session: Session, club_id: int) -> list[int]:
    rows = session.scalars(
        select(ClubMembership.user_id).where(
            ClubMembership.club_id == club_id,
            ClubMembership.role == "MANAGER",
            ClubMembership.status == "ACTIVE",
        )
    ).all()
    return [int(uid) for uid in rows]


def notify_club_request_submitted(
    session: Session,
    *,
    request_id: int,
    club_name: str,
) -> None:
    admin_ids = [
        int(uid)
        for uid in session.scalars(
            select(User.id).where(User.global_role == "ADMIN", User.status == "ACTIVE")
        ).all()
    ]
    create_notifications_safely(
        session,
        recipient_user_ids=admin_ids,
        notification_type="CLUB_REQUEST_SUBMITTED",
        resource_type="club_request",
        resource_id=request_id,
        safe_summary=f"Có yêu cầu thành lập câu lạc bộ mới: «{club_name}».",
    )


def notify_club_request_decision(
    background_tasks: BackgroundTasks,
    session: Session,
    *,
    requested_by_user_id: int,
    club_name: str,
    approved: bool,
    reason: str | None = None,
) -> None:
    row = session.execute(
        select(User.email_normalized, User.full_name).where(User.id == requested_by_user_id)
    ).first()
    summary = (
        f"Yêu cầu thành lập CLB «{club_name}» đã được phê duyệt."
        if approved
        else f"Yêu cầu thành lập CLB «{club_name}» bị từ chối."
    )
    create_notifications_safely(
        session,
        recipient_user_ids=[requested_by_user_id],
        notification_type="CLUB_REQUEST_DECIDED",
        resource_type="club_request",
        resource_id=None,
        safe_summary=summary,
    )
    if row is None:
        return
    dispatch_email_background(
        background_tasks,
        recipient=row.email_normalized,
        email=club_request_decision_email(
            full_name=row.full_name,
            club_name=club_name,
            approved=approved,
            reason=reason,
        ),
    )


def notify_membership_submitted(
    session: Session,
    *,
    club_id: int,
    applicant_name: str,
    application_id: int,
) -> None:
    club_name = session.scalar(select(Club.name).where(Club.id == club_id)) or f"CLB #{club_id}"
    manager_ids = _active_club_manager_ids(session, club_id)
    create_notifications_safely(
        session,
        recipient_user_ids=manager_ids,
        notification_type="MEMBERSHIP_SUBMITTED",
        resource_type="membership_application",
        resource_id=application_id,
        safe_summary=f"{applicant_name} vừa gửi đơn gia nhập «{club_name}».",
    )


def notify_membership_decision(
    background_tasks: BackgroundTasks,
    session: Session,
    *,
    applicant_user_id: int,
    club_id: int,
    approved: bool,
    reason: str | None = None,
) -> None:
    user_row = session.execute(
        select(User.email_normalized, User.full_name).where(User.id == applicant_user_id)
    ).first()
    club_name = session.scalar(select(Club.name).where(Club.id == club_id))
    display_club = club_name or f"CLB #{club_id}"
    summary = (
        f"Đơn gia nhập «{display_club}» đã được phê duyệt."
        if approved
        else f"Đơn gia nhập «{display_club}» chưa được chấp nhận."
    )
    create_notifications_safely(
        session,
        recipient_user_ids=[applicant_user_id],
        notification_type="MEMBERSHIP_DECIDED",
        resource_type="club",
        resource_id=club_id,
        safe_summary=summary,
    )
    if user_row is None or not club_name:
        return
    dispatch_email_background(
        background_tasks,
        recipient=user_row.email_normalized,
        email=membership_decision_email(
            full_name=user_row.full_name,
            club_name=club_name,
            approved=approved,
            reason=reason,
        ),
    )


def notify_member_left(
    session: Session,
    *,
    club_id: int,
    member_name: str,
) -> None:
    club_name = session.scalar(select(Club.name).where(Club.id == club_id)) or f"CLB #{club_id}"
    manager_ids = _active_club_manager_ids(session, club_id)
    create_notifications_safely(
        session,
        recipient_user_ids=manager_ids,
        notification_type="MEMBER_LEFT_CLUB",
        resource_type="club",
        resource_id=club_id,
        safe_summary=f"{member_name} đã rời câu lạc bộ «{club_name}».",
    )


def notify_event_registration(
    background_tasks: BackgroundTasks,
    session: Session,
    *,
    recipient_email: str,
    full_name: str,
    event_id: int,
    registered: bool,
) -> None:
    event_row = session.execute(
        select(Event.title, Event.starts_at, Event.location).where(Event.id == event_id)
    ).first()
    if event_row is None:
        return
    dispatch_email_background(
        background_tasks,
        recipient=recipient_email,
        email=event_registration_email(
            full_name=full_name,
            event_title=event_row.title,
            starts_at=event_row.starts_at,
            location=event_row.location,
            registered=registered,
        ),
    )


def notify_event_cancelled(
    background_tasks: BackgroundTasks,
    session: Session,
    *,
    event_id: int,
    event_title: str,
    starts_at: datetime,
    reason: str | None = None,
) -> None:
    recipients = session.execute(
        select(User.id, User.email_normalized, User.full_name)
        .join(EventRegistration, EventRegistration.user_id == User.id)
        .where(
            EventRegistration.event_id == event_id,
            EventRegistration.status == "REGISTERED",
        )
    ).all()
    create_notifications_safely(
        session,
        recipient_user_ids=[int(row.id) for row in recipients],
        notification_type="EVENT_CANCELLED",
        resource_type="event",
        resource_id=event_id,
        safe_summary=f"Sự kiện «{event_title}» mà bạn đã đăng ký vừa bị hủy.",
    )
    for row in recipients:
        dispatch_email_background(
            background_tasks,
            recipient=row.email_normalized,
            email=event_cancelled_email(
                full_name=row.full_name,
                event_title=event_title,
                starts_at=starts_at,
                reason=reason,
            ),
        )


def notify_task_assigned(
    background_tasks: BackgroundTasks,
    session: Session,
    *,
    assignee_membership_id: int | None,
    task_title: str,
    event_title: str,
    due_at: datetime | None,
) -> None:
    if assignee_membership_id is None:
        return
    row = session.execute(
        select(User.id, User.email_normalized, User.full_name)
        .join(ClubMembership, ClubMembership.user_id == User.id)
        .where(ClubMembership.id == assignee_membership_id)
    ).first()
    if row is None:
        return
    create_notifications_safely(
        session,
        recipient_user_ids=[int(row.id)],
        notification_type="TASK_ASSIGNED",
        resource_type="event_task",
        resource_id=None,
        safe_summary=f"Bạn được giao công việc mới «{task_title}» ({event_title}).",
    )
    dispatch_email_background(
        background_tasks,
        recipient=row.email_normalized,
        email=task_assigned_email(
            full_name=row.full_name,
            task_title=task_title,
            event_title=event_title,
            due_at=due_at,
        ),
    )


def notify_task_status_updated(
    session: Session,
    *,
    task_id: int,
    club_id: int,
    task_title: str,
    new_status: str,
    actor_user_id: int,
) -> None:
    manager_ids = [
        uid for uid in _active_club_manager_ids(session, club_id) if uid != actor_user_id
    ]
    if not manager_ids:
        return
    status_label = _TASK_STATUS_VI.get(new_status, new_status)
    create_notifications_safely(
        session,
        recipient_user_ids=manager_ids,
        notification_type="TASK_STATUS_UPDATED",
        resource_type="event_task",
        resource_id=task_id,
        safe_summary=f"Công việc «{task_title}» vừa được cập nhật sang trạng thái {status_label}.",
    )


def notify_club_status_changed(
    session: Session,
    *,
    club_id: int,
    club_name: str,
    suspended: bool,
    background_tasks: BackgroundTasks | None = None,
) -> None:
    manager_rows = session.execute(
        select(User.id, User.email_normalized, User.full_name)
        .join(ClubMembership, ClubMembership.user_id == User.id)
        .where(
            ClubMembership.club_id == club_id,
            ClubMembership.role == "MANAGER",
            ClubMembership.status == "ACTIVE",
        )
    ).all()
    if not manager_rows:
        return
    summary = (
        f"Câu lạc bộ «{club_name}» đã bị Quản trị viên tạm ngưng hoạt động."
        if suspended
        else f"Câu lạc bộ «{club_name}» đã được kích hoạt hoạt động trở lại."
    )
    create_notifications_safely(
        session,
        recipient_user_ids=[int(row.id) for row in manager_rows],
        notification_type="CLUB_STATUS_CHANGED",
        resource_type="club",
        resource_id=club_id,
        safe_summary=summary,
    )
    for row in manager_rows:
        dispatch_email_background(
            background_tasks,
            recipient=row.email_normalized,
            email=club_status_changed_email(
                full_name=row.full_name,
                club_name=club_name,
                suspended=suspended,
            ),
        )


def notify_member_role_changed(
    session: Session,
    *,
    user_id: int,
    club_id: int,
    club_name: str,
    new_role: str,
    background_tasks: BackgroundTasks | None = None,
) -> None:
    role_label = "Quản lý câu lạc bộ" if new_role == "MANAGER" else "Thành viên"
    create_notifications_safely(
        session,
        recipient_user_ids=[user_id],
        notification_type="CLUB_MEMBER_ROLE_CHANGED",
        resource_type="club",
        resource_id=club_id,
        safe_summary=f"Vai trò của bạn tại CLB «{club_name}» đã được cập nhật thành {role_label}.",
    )
    row = session.execute(
        select(User.email_normalized, User.full_name).where(User.id == user_id)
    ).first()
    if row is not None:
        dispatch_email_background(
            background_tasks,
            recipient=row.email_normalized,
            email=member_role_changed_email(
                full_name=row.full_name,
                club_name=club_name,
                new_role=new_role,
            ),
        )


def notify_member_removed(
    session: Session,
    *,
    user_id: int,
    club_id: int,
    club_name: str,
    background_tasks: BackgroundTasks | None = None,
) -> None:
    create_notifications_safely(
        session,
        recipient_user_ids=[user_id],
        notification_type="CLUB_MEMBER_REMOVED",
        resource_type="club",
        resource_id=club_id,
        safe_summary=f"Bạn đã bị gỡ khỏi danh sách thành viên của CLB «{club_name}».",
    )
    row = session.execute(
        select(User.email_normalized, User.full_name).where(User.id == user_id)
    ).first()
    if row is not None:
        dispatch_email_background(
            background_tasks,
            recipient=row.email_normalized,
            email=member_removed_email(full_name=row.full_name, club_name=club_name),
        )
