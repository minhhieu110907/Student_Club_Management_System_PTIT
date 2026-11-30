"""Vietnamese email notification templates for the 6 approved SCMS events."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta, timezone

from app.core.email import RenderedEmail

_VN_TZ = timezone(timedelta(hours=7))


def _fmt_vn(dt: datetime | None) -> str:
    if dt is None:
        return "Chưa xác định"
    aware = dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt
    return aware.astimezone(_VN_TZ).strftime("%H:%M %d/%m/%Y (UTC+7)")


def password_changed_email(*, full_name: str) -> RenderedEmail:
    return RenderedEmail(
        subject="[SCMS] Thông báo đổi mật khẩu thành công",
        text=(
            f"Xin chào {full_name},\n\n"
            "Mật khẩu tài khoản SCMS của bạn vừa được thay đổi thành công.\n"
            "Nếu bạn không thực hiện thao tác này, vui lòng liên hệ Quản trị viên hệ thống ngay lập tức.\n\n"
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def club_request_decision_email(
    *,
    full_name: str,
    club_name: str,
    approved: bool,
    reason: str | None = None,
) -> RenderedEmail:
    if approved:
        body = (
            f"Xin chào {full_name},\n\n"
            f'Yêu cầu thành lập câu lạc bộ "{club_name}" của bạn đã được Quản trị viên PHÊ DUYỆT.\n'
            "Bạn đã được cấp quyền Quản lý câu lạc bộ và có thể bắt đầu tạo sự kiện, duyệt thành viên.\n\n"
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        )
        return RenderedEmail(
            subject=f'[SCMS] Yêu cầu lập CLB "{club_name}" đã được phê duyệt',
            text=body,
        )
    reason_line = f"\nLý do từ chối: {reason}\n" if reason else "\n"
    body = (
        f"Xin chào {full_name},\n\n"
        f'Yêu cầu thành lập câu lạc bộ "{club_name}" của bạn chưa được phê duyệt.'
        f"{reason_line}\n"
        "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
    )
    return RenderedEmail(
        subject=f'[SCMS] Yêu cầu lập CLB "{club_name}" bị từ chối',
        text=body,
    )


def membership_decision_email(
    *,
    full_name: str,
    club_name: str,
    approved: bool,
    reason: str | None = None,
) -> RenderedEmail:
    if approved:
        return RenderedEmail(
            subject=f'[SCMS] Đơn gia nhập "{club_name}" đã được chấp nhận',
            text=(
                f"Xin chào {full_name},\n\n"
                f'Chúc mừng! Đơn gia nhập câu lạc bộ "{club_name}" của bạn đã được PHÊ DUYỆT.\n'
                "Bạn đã là thành viên chính thức và có thể tham gia các sự kiện nội bộ của CLB.\n\n"
                "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
            ),
        )
    reason_line = f"\nLý do: {reason}\n" if reason else "\n"
    return RenderedEmail(
        subject=f'[SCMS] Đơn gia nhập "{club_name}" chưa được chấp nhận',
        text=(
            f"Xin chào {full_name},\n\n"
            f'Rất tiếc, đơn gia nhập câu lạc bộ "{club_name}" của bạn đã bị từ chối.'
            f"{reason_line}\n"
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def event_registration_email(
    *,
    full_name: str,
    event_title: str,
    starts_at: datetime,
    location: str,
    registered: bool,
) -> RenderedEmail:
    if registered:
        return RenderedEmail(
            subject=f'[SCMS] Xác nhận đăng ký sự kiện "{event_title}"',
            text=(
                f"Xin chào {full_name},\n\n"
                f'Bạn đã đăng ký tham gia sự kiện "{event_title}" thành công.\n'
                f"- Thời gian: {_fmt_vn(starts_at)}\n"
                f"- Địa điểm: {location}\n\n"
                "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
            ),
        )
    return RenderedEmail(
        subject=f'[SCMS] Xác nhận hủy đăng ký sự kiện "{event_title}"',
        text=(
            f"Xin chào {full_name},\n\n"
            f'Bạn đã hủy đăng ký tham gia sự kiện "{event_title}" ({_fmt_vn(starts_at)}).\n\n'
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def event_cancelled_email(
    *,
    full_name: str,
    event_title: str,
    starts_at: datetime,
    reason: str | None = None,
) -> RenderedEmail:
    reason_line = f"\nLý do hủy: {reason}\n" if reason else "\n"
    return RenderedEmail(
        subject=f'[SCMS] Thông báo hủy sự kiện "{event_title}"',
        text=(
            f"Xin chào {full_name},\n\n"
            f'Sự kiện "{event_title}" (dự kiến lúc {_fmt_vn(starts_at)}) mà bạn đã đăng ký vừa bị hủy.'
            f"{reason_line}\n"
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def task_assigned_email(
    *,
    full_name: str,
    task_title: str,
    event_title: str,
    due_at: datetime | None,
) -> RenderedEmail:
    return RenderedEmail(
        subject=f"[SCMS] Bạn được giao công việc mới: {task_title}",
        text=(
            f"Xin chào {full_name},\n\n"
            f'Bạn vừa được giao công việc mới trong sự kiện "{event_title}":\n'
            f"- Công việc: {task_title}\n"
            f"- Hạn hoàn thành: {_fmt_vn(due_at)}\n\n"
            "Vui lòng đăng nhập SCMS để theo dõi và cập nhật tiến độ.\n\n"
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def registration_welcome_email(*, full_name: str) -> RenderedEmail:
    return RenderedEmail(
        subject="[SCMS] Chào mừng bạn đăng ký tài khoản thành công",
        text=(
            f"Xin chào {full_name},\n\n"
            "Tài khoản sinh viên của bạn trên Hệ thống Quản lý Câu lạc bộ Sinh viên (SCMS) "
            "đã được tạo thành công.\n"
            "Bạn có thể đăng nhập để khám phá câu lạc bộ, đăng ký sự kiện và theo dõi công việc.\n\n"
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def club_status_changed_email(
    *,
    full_name: str,
    club_name: str,
    suspended: bool,
) -> RenderedEmail:
    if suspended:
        return RenderedEmail(
            subject=f'[SCMS] Câu lạc bộ "{club_name}" đã bị tạm ngưng hoạt động',
            text=(
                f"Xin chào {full_name},\n\n"
                f'Quản trị viên hệ thống vừa tạm ngưng hoạt động của câu lạc bộ "{club_name}".\n'
                "Trong thời gian tạm ngưng, câu lạc bộ không thể tạo/công bố sự kiện hoặc nhận đơn mới.\n\n"
                "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
            ),
        )
    return RenderedEmail(
        subject=f'[SCMS] Câu lạc bộ "{club_name}" đã được kích hoạt lại',
        text=(
            f"Xin chào {full_name},\n\n"
            f'Câu lạc bộ "{club_name}" đã được Quản trị viên kích hoạt hoạt động trở lại.\n\n'
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def member_role_changed_email(
    *,
    full_name: str,
    club_name: str,
    new_role: str,
) -> RenderedEmail:
    role_label = "Quản lý câu lạc bộ" if new_role == "MANAGER" else "Thành viên"
    return RenderedEmail(
        subject=f'[SCMS] Cập nhật vai trò tại câu lạc bộ "{club_name}"',
        text=(
            f"Xin chào {full_name},\n\n"
            f'Vai trò của bạn tại câu lạc bộ "{club_name}" vừa được cập nhật thành: {role_label}.\n\n'
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )


def member_removed_email(*, full_name: str, club_name: str) -> RenderedEmail:
    return RenderedEmail(
        subject=f'[SCMS] Thông báo thay đổi tư cách thành viên tại "{club_name}"',
        text=(
            f"Xin chào {full_name},\n\n"
            f'Bạn đã được Quản lý câu lạc bộ gỡ khỏi danh sách thành viên đang hoạt động của "{club_name}".\n\n'
            "Trân trọng,\nHệ thống Quản lý Câu lạc bộ Sinh viên (SCMS)"
        ),
    )
