"""Zero-token Fast-Path orchestrator for SCMS AI Assistant (adapted from RetailOps V1)."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable
from datetime import UTC, datetime, timedelta, timezone
from typing import Any, Literal

from app.core.exceptions import BadRequestException, ForbiddenError, NotFoundException
from app.modules.ai.exceptions import (
    AIProviderTimeoutError,
    AIToolBudgetExceededError,
    AIToolValidationError,
)
from app.modules.ai.tool_executor import BoundToolRequest

FASTPATH_MODEL_NAME = "scms-fastpath-v1"

_EVENT_ID_PATTERN = re.compile(r"(?:event|su kien|sự kiện)\s*#?\s*(\d+)|#(\d+)", re.IGNORECASE)

_GREETINGS = frozenset(
    {
        "xin chao",
        "chao",
        "chao ban",
        "chao ai",
        "hello",
        "hi",
        "hey",
    }
)

_HELP_PHRASES = frozenset(
    {
        "help",
        "huong dan",
        "tro giup",
        "ban lam duoc gi",
        "ban co the lam gi",
        "huong dan su dung",
        "huong dan su dung tro ly",
    }
)

_ANALYTICAL_GUARDS = (
    "so sanh",
    "tai sao",
    "giai thich",
    "cong thuc",
    "la gi",
    "hoat dong nhu the nao",
    "khong can",
    "dung ",
    "nhieu nhat",
    "it nhat",
)

_STATUS_VI = {
    "TODO": "Chưa làm",
    "IN_PROGRESS": "Đang làm",
    "DONE": "Hoàn thành",
    "REGISTERED": "Đã đăng ký",
    "CANCELLED": "Đã hủy",
    "PUBLISHED": "Đang mở",
    "COMPLETED": "Đã kết thúc",
    "DRAFT": "Bản nháp",
}


def _strip_diacritics(text: str) -> str:
    normalized = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    return "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")


def _normalize(text: str) -> str:
    ascii_text = _strip_diacritics(text).casefold()
    cleaned = re.sub(r"[?!.,:;]+", " ", ascii_text)
    return " ".join(cleaned.split())


_VN_TZ = timezone(timedelta(hours=7))


def _format_dt(value: Any) -> str:
    if not value:
        return "Chưa xác định"
    parsed: datetime | None = None
    if isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return value
    elif isinstance(value, datetime):
        parsed = value
    if parsed is None:
        return str(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(_VN_TZ).strftime("%d/%m/%Y %H:%M")


def _translate_status(status: Any) -> str:
    key = str(status or "").upper()
    return _STATUS_VI.get(key, key or "Không rõ")


def _greeting_reply() -> str:
    return (
        "Xin chào! Mình là Trợ lý SCMS. Bạn có thể hỏi nhanh các thông tin sau (không tốn token):\n"
        "- Tổng quan hoạt động của tôi\n"
        "- Liệt kê các sự kiện sắp diễn ra\n"
        "- Tôi đã đăng ký những sự kiện nào?\n"
        "- Tôi có những công việc nào cần làm?\n"
        "- Tiến độ sự kiện #<ID>"
    )


def _help_reply() -> str:
    return (
        "Hướng dẫn sử dụng Trợ lý SCMS (xử lý nhanh 0 token cho các câu hỏi tra cứu):\n"
        '- Tra cứu sự kiện: "Liệt kê các sự kiện sắp diễn ra"\n'
        '- Xem đăng ký của bạn: "Tôi đã đăng ký những sự kiện nào?"\n'
        '- Xem công việc được giao: "Tôi có những công việc nào cần làm?" '
        "(có thể lọc theo chưa làm / đang làm / hoàn thành)\n"
        '- Xem tiến độ sự kiện: "Tiến độ sự kiện #<ID>"\n'
        '- Xem tóm tắt cá nhân: "Tổng quan hoạt động của tôi"'
    )


def _format_upcoming_events(data: dict[str, Any]) -> str:
    items = data.get("items", [])
    if not items:
        return "Hiện chưa có sự kiện sắp diễn ra nào khả dụng với tài khoản của bạn."
    lines = [f"Hiện có {data.get('total', len(items))} sự kiện sắp diễn ra:"]
    for item in items[:5]:
        lines.append(
            f"- [#{item.get('id')}] {item.get('title', 'Chưa đặt tên')} "
            f"({item.get('club_name', 'CLB')}) — {_format_dt(item.get('starts_at'))} "
            f"({item.get('registration_count', 0)}/{item.get('capacity', 0)} lượt đăng ký)"
        )
    return "\n".join(lines)


def _format_my_registrations(data: dict[str, Any]) -> str:
    items = data.get("items", [])
    if not items:
        return "Bạn chưa có lượt đăng ký sự kiện nào."
    lines = [f"Bạn có {data.get('total', len(items))} lượt đăng ký sự kiện:"]
    for item in items[:5]:
        lines.append(
            f"- {item.get('event_title', 'Sự kiện')} — "
            f"{_translate_status(item.get('status'))} "
            f"({_format_dt(item.get('event_starts_at'))})"
        )
    return "\n".join(lines)


def _format_my_tasks(data: dict[str, Any]) -> str:
    items = data.get("items", [])
    if not items:
        return "Bạn hiện chưa có công việc nào được giao."
    lines = [f"Bạn có {data.get('total', len(items))} công việc được giao:"]
    for item in items[:5]:
        due_part = f" — Hạn: {_format_dt(item.get('due_at'))}" if item.get("due_at") else ""
        lines.append(
            f"- {item.get('title', 'Công việc')} [{_translate_status(item.get('status'))}] "
            f"({item.get('event_title', 'Sự kiện')}){due_part}"
        )
    return "\n".join(lines)


def _format_event_progress(data: dict[str, Any]) -> str:
    return (
        f"Tiến độ công việc của sự kiện #{data.get('event_id')}:\n"
        f"- Tổng số công việc: {data.get('total', 0)}\n"
        f"- Chưa làm: {data.get('todo', 0)}\n"
        f"- Đang làm: {data.get('in_progress', 0)}\n"
        f"- Hoàn thành: {data.get('done', 0)}"
    )


def _execute_tool_safe(
    bound_request: BoundToolRequest,
    tool_name: str,
    arguments: dict[str, Any],
) -> tuple[dict[str, Any] | None, str | None]:
    try:
        result = bound_request.executor.execute(
            tool_name=tool_name,
            arguments=arguments,
            context=bound_request.context,
        )
        return result.data, None
    except (AIProviderTimeoutError, AIToolBudgetExceededError):
        raise
    except (
        ForbiddenError,
        NotFoundException,
        BadRequestException,
        AIToolValidationError,
    ) as exc:
        return None, f"Không thể hoàn tất tra cứu ({exc.error_code}): {exc.message}"


def _run_overview(bound_request: BoundToolRequest) -> str:
    events_data, events_err = _execute_tool_safe(
        bound_request, "list_upcoming_events", {"page": 1, "page_size": 5}
    )
    regs_data, regs_err = _execute_tool_safe(
        bound_request, "get_my_registrations", {"page": 1, "page_size": 5}
    )
    tasks_data, tasks_err = _execute_tool_safe(
        bound_request, "get_my_tasks", {"page": 1, "page_size": 5}
    )

    sections: list[str] = ["Tổng quan hoạt động của bạn:"]
    if events_err:
        sections.append(f"- Sự kiện sắp diễn ra: {events_err}")
    elif events_data is not None:
        sections.append(_format_upcoming_events(events_data))
    if regs_err:
        sections.append(f"- Đăng ký của bạn: {regs_err}")
    elif regs_data is not None:
        sections.append(_format_my_registrations(regs_data))
    if tasks_err:
        sections.append(f"- Công việc của bạn: {tasks_err}")
    elif tasks_data is not None:
        sections.append(_format_my_tasks(tasks_data))
    return "\n\n".join(sections)


def _detect_task_status_filter(norm: str) -> str | None:
    if any(k in norm for k in ("chua lam", "can lam", "todo")):
        return "TODO"
    if any(k in norm for k in ("dang lam", "in progress")):
        return "IN_PROGRESS"
    if any(k in norm for k in ("hoan thanh", "da xong", "done")):
        return "DONE"
    return None


def _detect_reg_status_filter(norm: str) -> str | None:
    if any(k in norm for k in ("da huy", "cancelled")):
        return "CANCELLED"
    if any(k in norm for k in ("dang dang ky", "registered")):
        return "REGISTERED"
    return None


def _run_single_tool(
    bound_request: BoundToolRequest,
    tool_name: str,
    arguments: dict[str, Any],
    formatter: Callable[[dict[str, Any]], str],
) -> str:
    data, error = _execute_tool_safe(bound_request, tool_name, arguments)
    if error:
        return error
    assert data is not None
    return formatter(data)


def try_fastpath_reply(
    *,
    prompt: str,
    bound_request: BoundToolRequest,
) -> str | None:
    """Return a zero-token Vietnamese reply when prompt matches a safe Fast-Path pattern."""
    norm = _normalize(prompt)
    if not norm:
        return None

    if norm in _GREETINGS:
        return _greeting_reply()
    if norm in _HELP_PHRASES:
        return _help_reply()

    if any(guard in norm for guard in _ANALYTICAL_GUARDS):
        return None

    if any(k in norm for k in ("tong quan", "tinh hinh cua toi", "hom nay toi co gi", "tom tat")):
        return _run_overview(bound_request)

    if any(k in norm for k in ("tien do", "progress")):
        match = _EVENT_ID_PATTERN.search(prompt)
        if match:
            event_id = int(match.group(1) or match.group(2))
            return _run_single_tool(
                bound_request,
                "get_event_progress",
                {"event_id": event_id},
                _format_event_progress,
            )

    if any(k in norm for k in ("cong viec", "nhiem vu", "task")):
        args: dict[str, Any] = {"page": 1, "page_size": 10}
        status = _detect_task_status_filter(norm)
        if status and "nao can lam" not in norm:
            args["status"] = status
        return _run_single_tool(bound_request, "get_my_tasks", args, _format_my_tasks)

    if any(k in norm for k in ("dang ky", "registration", "registered", "tham gia")):
        args = {"page": 1, "page_size": 10}
        status = _detect_reg_status_filter(norm)
        if status:
            args["status"] = status
        return _run_single_tool(
            bound_request,
            "get_my_registrations",
            args,
            _format_my_registrations,
        )

    if any(k in norm for k in ("su kien", "upcoming event")):
        return _run_single_tool(
            bound_request,
            "list_upcoming_events",
            {"page": 1, "page_size": 10},
            _format_upcoming_events,
        )

    return None


def format_mock_tool_reply(tool_name: str, data: dict[str, Any]) -> str:
    """Format MockAIProvider tool output in Vietnamese."""
    if tool_name == "list_upcoming_events":
        return _format_upcoming_events(data)
    if tool_name == "get_my_registrations":
        return _format_my_registrations(data)
    if tool_name == "get_my_tasks":
        return _format_my_tasks(data)
    if tool_name == "get_event_progress":
        return _format_event_progress(data)
    return "Đã hoàn tất tra cứu dữ liệu."


def is_greeting_or_help(prompt: str) -> bool:
    norm = _normalize(prompt)
    return norm in _GREETINGS or norm in _HELP_PHRASES


def get_provider_display_label(provider: Literal["mock", "gemini"]) -> str:
    return "Gemini" if provider == "gemini" else "Chế độ minh họa"
