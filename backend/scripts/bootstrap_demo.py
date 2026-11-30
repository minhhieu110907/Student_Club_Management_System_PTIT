"""One-shot database migration and optional demo seed bootstrap for Docker Compose.

Transaction and concurrency model:

- The deterministic seed and the live demo scenario run inside one ``engine.begin()``
  transaction, so any failure rolls back every demo row together.
- The demo seed only runs against a database without users or clubs. Compose starts exactly
  one ``bootstrap`` container before the API, so no API write can race with it.
- If two bootstrap processes still run concurrently against the same empty database, both
  insert the same users first. ``users.email_normalized`` is unique, so the second transaction
  blocks on that index entry and then fails with a duplicate-key error once the first commits.
  The loser rolls back completely; duplicate events or tasks cannot be committed.
- Existing rows are never silently reused when their state no longer satisfies the business
  invariants enforced by the service layer; the bootstrap fails closed instead.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

import sqlalchemy as sa
from sqlalchemy.exc import SQLAlchemyError

from app.core.security.password import hash_password
from scripts.seed import ALLOWED_ENVIRONMENTS, SeedError, _seed, _validate_environment

DEFAULT_WAIT_SECONDS = 60
DEMO_CLUB_NAME = "Câu lạc bộ Robotics"
DEMO_EVENT_TITLE = "Ngày hội Trình diễn Robotics Trực tiếp"
DEMO_TASK_TITLE = "Chuẩn bị bàn check-in sự kiện demo"
DEMO_EVENT_CAPACITY = 20
DEMO_EVENT_LEAD_TIME = timedelta(days=14)
DEMO_RESET_HINT = "reset local demo data with `docker compose down -v` and start again"
DEMO_ACCOUNTS = (
    ("admin@scms.example.com", "Quản trị viên Hệ thống Demo", "ADMIN"),
    ("alex@scms.example.com", "Trần Minh Quảng", "STUDENT"),
    ("student@scms.example.com", "Lê Nguyễn Việt", "STUDENT"),
)


def _database_url() -> str:
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        raise RuntimeError("DATABASE_URL must be set before running bootstrap")
    return database_url


def _wait_for_mysql(engine: sa.Engine, timeout_seconds: int = DEFAULT_WAIT_SECONDS) -> None:
    deadline = time.monotonic() + timeout_seconds
    last_error: Exception | None = None
    while time.monotonic() < deadline:
        try:
            with engine.connect() as connection:
                if connection.scalar(sa.text("SELECT 1")) == 1:
                    return
        except SQLAlchemyError as exc:
            last_error = exc
        time.sleep(2)
    raise RuntimeError(f"MySQL did not become ready within {timeout_seconds}s: {last_error}")


def _run_migrations() -> None:
    print("Running Alembic migrations (upgrade head)...", flush=True)
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "-c", "alembic.ini", "upgrade", "head"],
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"Alembic migration failed with exit code {result.returncode}")


def _maybe_seed_demo(engine: sa.Engine) -> None:
    if os.getenv("SCMS_ALLOW_DEMO_SEED", "").strip() != "1":
        print("SCMS_ALLOW_DEMO_SEED is not 1; skipping demo seed.", flush=True)
        return

    environment = os.getenv("SCMS_ENV", "").strip().lower()
    if environment not in ALLOWED_ENVIRONMENTS:
        raise SeedError("Demo seed refused: SCMS_ENV must be one of development, demo, or test")

    _validate_environment()
    if engine.dialect.name != "mysql":
        raise SeedError("Demo seed supports only MySQL")

    with engine.connect() as connection:
        has_users = connection.scalar(sa.text("SELECT 1 FROM users LIMIT 1"))
        has_clubs = connection.scalar(sa.text("SELECT 1 FROM clubs LIMIT 1"))
    if has_users is not None or has_clubs is not None:
        print(
            "Database already contains existing data; skipping demo seed without modifying rows.",
            flush=True,
        )
        return

    if not os.getenv("SCMS_DEMO_PASSWORD_HASH"):
        demo_password = os.getenv("SCMS_DEMO_PASSWORD", "").strip()
        if not demo_password:
            raise SeedError(
                "Set SCMS_DEMO_PASSWORD_HASH or SCMS_DEMO_PASSWORD when SCMS_ALLOW_DEMO_SEED=1"
            )
        os.environ["SCMS_DEMO_PASSWORD_HASH"] = hash_password(demo_password)

    with engine.begin() as connection:
        database_name = connection.scalar(sa.text("SELECT DATABASE()"))
        if not database_name:
            raise SeedError("Demo seed refused: connection has no selected database")
        counts = _seed(connection)
        _ensure_login_demo_accounts(connection)

    print("SCMS demo seed completed:", flush=True)
    for table_name in sorted(counts):
        print(f"  {table_name}: {counts[table_name]}", flush=True)


def _utc_now() -> datetime:
    """Return naive UTC, matching how every SCMS service persists DATETIME(6) values."""
    return datetime.now(UTC).replace(tzinfo=None)


def _ensure_login_demo_accounts(
    connection: sa.Connection,
    *,
    utc_now: datetime | None = None,
) -> None:
    """Provision login-capable demo accounts plus one live event scenario.

    The caller owns the transaction. Every step either reuses a row that still satisfies the
    service-layer invariants or inserts a new valid row; anything else raises ``SeedError``.
    """
    password_hash = os.environ["SCMS_DEMO_PASSWORD_HASH"]
    now = _utc_now() if utc_now is None else utc_now

    user_ids: dict[str, int] = {}
    for email, full_name, role in DEMO_ACCOUNTS:
        user_ids[email] = _ensure_demo_user(
            connection,
            email=email,
            full_name=full_name,
            role=role,
            password_hash=password_hash,
            now=now,
        )

    club_id = _require_active_demo_club(connection)
    manager_user_id = user_ids["alex@scms.example.com"]
    student_user_id = user_ids["student@scms.example.com"]

    _ensure_active_membership(
        connection,
        club_id=club_id,
        user_id=manager_user_id,
        role="MANAGER",
        joined_at=now,
        source_application_id=None,
    )
    student_membership_id = _ensure_student_membership(
        connection,
        club_id=club_id,
        student_user_id=student_user_id,
        reviewer_user_id=manager_user_id,
        now=now,
    )
    _ensure_upcoming_demo_scenario(
        connection,
        club_id=club_id,
        manager_user_id=manager_user_id,
        student_user_id=student_user_id,
        student_membership_id=student_membership_id,
        utc_now=now,
    )
    _ensure_rich_demo_account_data(
        connection,
        admin_user_id=user_ids["admin@scms.example.com"],
        manager_user_id=manager_user_id,
        student_user_id=student_user_id,
        primary_club_id=club_id,
        student_membership_id=student_membership_id,
        utc_now=now,
    )


def _ensure_demo_user(
    connection: sa.Connection,
    *,
    email: str,
    full_name: str,
    role: str,
    password_hash: str,
    now: datetime,
) -> int:
    existing = (
        connection.execute(
            sa.text(
                "SELECT id, global_role, status FROM users WHERE email_normalized = :email LIMIT 1"
            ),
            {"email": email},
        )
        .mappings()
        .first()
    )
    if existing is not None:
        if existing["global_role"] != role or existing["status"] != "ACTIVE":
            raise SeedError(
                f"Existing demo account {email} must be ACTIVE with role {role}; {DEMO_RESET_HINT}"
            )
        return int(existing["id"])

    result = connection.execute(
        sa.text(
            "INSERT INTO users (email_normalized, full_name, password_hash, "
            "global_role, status, created_at, updated_at) "
            "VALUES (:email, :full_name, :password_hash, :role, 'ACTIVE', :now, :now)"
        ),
        {
            "email": email,
            "full_name": full_name,
            "password_hash": password_hash,
            "role": role,
            "now": now,
        },
    )
    return int(result.lastrowid)


def _require_active_demo_club(connection: sa.Connection) -> int:
    club = (
        connection.execute(
            sa.text("SELECT id, status FROM clubs WHERE name = :name LIMIT 1"),
            {"name": DEMO_CLUB_NAME},
        )
        .mappings()
        .first()
    )
    if club is None:
        raise SeedError(f"Demo club {DEMO_CLUB_NAME!r} is missing; {DEMO_RESET_HINT}")
    if club["status"] != "ACTIVE":
        raise SeedError(f"Demo club {DEMO_CLUB_NAME!r} must be ACTIVE; {DEMO_RESET_HINT}")
    return int(club["id"])


def _ensure_active_membership(
    connection: sa.Connection,
    *,
    club_id: int,
    user_id: int,
    role: str,
    joined_at: datetime,
    source_application_id: int | None,
) -> int:
    """Reuse or insert one ACTIVE membership; ``uq_membership_active`` rejects duplicates."""
    existing = (
        connection.execute(
            sa.text(
                "SELECT id, role FROM club_memberships "
                "WHERE club_id = :club_id AND user_id = :user_id AND status = 'ACTIVE' LIMIT 1"
            ),
            {"club_id": club_id, "user_id": user_id},
        )
        .mappings()
        .first()
    )
    if existing is not None:
        if existing["role"] != role:
            raise SeedError(
                f"Existing ACTIVE demo membership for user {user_id} must have role {role}; "
                f"{DEMO_RESET_HINT}"
            )
        return int(existing["id"])

    result = connection.execute(
        sa.text(
            "INSERT INTO club_memberships "
            "(club_id, user_id, source_application_id, role, status, joined_at, ended_at) "
            "VALUES (:club_id, :user_id, :source_application_id, :role, 'ACTIVE', "
            ":joined_at, NULL)"
        ),
        {
            "club_id": club_id,
            "user_id": user_id,
            "source_application_id": source_application_id,
            "role": role,
            "joined_at": joined_at,
        },
    )
    return int(result.lastrowid)


def _ensure_student_membership(
    connection: sa.Connection,
    *,
    club_id: int,
    student_user_id: int,
    reviewer_user_id: int,
    now: datetime,
) -> int:
    """Verify or create the student MEMBER through an APPROVED application.

    ``source_application_id IS NULL`` is reserved for founding managers, so a demo MEMBER
    must reference an APPROVED application matching the same club and user, matching the
    service-layer approval flow and composite FK ``fk_memberships_source_application``.
    """
    existing = (
        connection.execute(
            sa.text(
                "SELECT m.id, m.role, m.source_application_id, "
                "a.club_id AS app_club_id, a.user_id AS app_user_id, a.status AS app_status "
                "FROM club_memberships AS m "
                "LEFT JOIN membership_applications AS a ON a.id = m.source_application_id "
                "WHERE m.club_id = :club_id AND m.user_id = :user_id AND m.status = 'ACTIVE' "
                "LIMIT 1"
            ),
            {"club_id": club_id, "user_id": student_user_id},
        )
        .mappings()
        .first()
    )
    if existing is not None:
        has_valid_provenance = (
            existing["source_application_id"] is not None
            and existing["app_club_id"] == club_id
            and existing["app_user_id"] == student_user_id
            and existing["app_status"] == "APPROVED"
        )
        if existing["role"] != "MEMBER" or not has_valid_provenance:
            raise SeedError(
                f"Existing ACTIVE demo membership for user {student_user_id} must be MEMBER "
                f"with an APPROVED application; {DEMO_RESET_HINT}"
            )
        return int(existing["id"])

    application = connection.execute(
        sa.text(
            "INSERT INTO membership_applications "
            "(club_id, user_id, motivation, status, reviewed_by, reviewed_at, "
            "rejection_reason, created_at) "
            "VALUES (:club_id, :user_id, :motivation, 'APPROVED', :reviewed_by, :now, "
            "NULL, :now)"
        ),
        {
            "club_id": club_id,
            "user_id": student_user_id,
            "motivation": "Demo application approved by the Robotics Collective manager.",
            "reviewed_by": reviewer_user_id,
            "now": now,
        },
    )
    return _ensure_active_membership(
        connection,
        club_id=club_id,
        user_id=student_user_id,
        role="MEMBER",
        joined_at=now,
        source_application_id=int(application.lastrowid),
    )


def _validate_existing_demo_event(event: Mapping[str, Any], utc_now: datetime) -> None:
    """Fail closed when a reused demo event no longer matches registration invariants."""
    problems: list[str] = []
    if event["status"] != "PUBLISHED":
        problems.append(f"status={event['status']}")
    if event["visibility"] != "PUBLIC_STUDENTS":
        problems.append(f"visibility={event['visibility']}")
    if utc_now < event["registration_opens_at"] or utc_now > event["registration_closes_at"]:
        problems.append("registration window is closed")
    if utc_now >= event["ends_at"]:
        problems.append("event already ended")

    if problems:
        raise SeedError(
            f"Existing demo event {DEMO_EVENT_TITLE!r} is no longer suitable "
            f"({', '.join(problems)}); {DEMO_RESET_HINT}"
        )


def _ensure_upcoming_demo_scenario(
    connection: sa.Connection,
    *,
    club_id: int,
    manager_user_id: int,
    student_user_id: int,
    student_membership_id: int,
    utc_now: datetime,
) -> None:
    """Seed one upcoming published event, registration, and task for live demo accounts.

    Mirrors the service-layer invariants: event times satisfy create/update validation,
    the registration window contains ``utc_now``, ``registration_count`` is recomputed from
    active registrations (``ck_event_count_bounds`` rejects overflow), and the task assignee
    is an ACTIVE membership of the organizing club (composite FK on ``(id, club_id)``).
    """
    starts_at = utc_now + DEMO_EVENT_LEAD_TIME
    ends_at = starts_at + timedelta(hours=2)
    registration_opens_at = utc_now
    registration_closes_at = starts_at - timedelta(days=1)
    cancellation_deadline_at = starts_at - timedelta(days=2)

    existing_event = (
        connection.execute(
            sa.text(
                "SELECT id, status, visibility, registration_opens_at, registration_closes_at, "
                "ends_at, capacity, registration_count "
                "FROM events WHERE club_id = :club_id AND title = :title LIMIT 1"
            ),
            {"club_id": club_id, "title": DEMO_EVENT_TITLE},
        )
        .mappings()
        .first()
    )
    if existing_event is not None:
        _validate_existing_demo_event(existing_event, utc_now)
        event_id = int(existing_event["id"])
        _validate_existing_demo_registration(
            connection,
            event_id=event_id,
            student_user_id=student_user_id,
            expected_count=int(existing_event["registration_count"]),
            capacity=int(existing_event["capacity"]),
        )
    else:
        result = connection.execute(
            sa.text(
                "INSERT INTO events "
                "(club_id, created_by, title, description, location, status, visibility, "
                "starts_at, ends_at, registration_opens_at, registration_closes_at, "
                "cancellation_deadline_at, capacity, registration_count, version, "
                "published_at, cancelled_at, cancellation_reason, created_at, updated_at) "
                "VALUES (:club_id, :created_by, :title, :description, :location, 'PUBLISHED', "
                "'PUBLIC_STUDENTS', :starts_at, :ends_at, :registration_opens_at, "
                ":registration_closes_at, :cancellation_deadline_at, :capacity, 0, 0, "
                ":now, NULL, NULL, :now, :now)"
            ),
            {
                "club_id": club_id,
                "created_by": manager_user_id,
                "title": DEMO_EVENT_TITLE,
                "description": (
                    "Sự kiện sắp diễn ra dùng để kiểm thử đăng ký, công việc và trợ lý AI."
                ),
                "location": "Hội trường Đổi mới A1",
                "starts_at": starts_at,
                "ends_at": ends_at,
                "registration_opens_at": registration_opens_at,
                "registration_closes_at": registration_closes_at,
                "cancellation_deadline_at": cancellation_deadline_at,
                "capacity": DEMO_EVENT_CAPACITY,
                "now": utc_now,
            },
        )
        event_id = int(result.lastrowid)
        connection.execute(
            sa.text(
                "INSERT INTO event_registrations "
                "(event_id, user_id, status, registered_at, cancelled_at, cancellation_reason) "
                "VALUES (:event_id, :user_id, 'REGISTERED', :registered_at, NULL, NULL)"
            ),
            {
                "event_id": event_id,
                "user_id": student_user_id,
                "registered_at": utc_now,
            },
        )
        connection.execute(
            sa.text(
                "UPDATE events SET registration_count = ("
                "SELECT COUNT(*) FROM event_registrations "
                "WHERE event_id = :event_id AND status = 'REGISTERED'"
                "), version = version + 1, updated_at = :now WHERE id = :event_id"
            ),
            {"event_id": event_id, "now": utc_now},
        )

    existing_task = (
        connection.execute(
            sa.text(
                "SELECT id, event_id, club_id, assignee_membership_id, created_by, status "
                "FROM event_tasks WHERE event_id = :event_id AND title = :title LIMIT 1"
            ),
            {"event_id": event_id, "title": DEMO_TASK_TITLE},
        )
        .mappings()
        .first()
    )
    if existing_task is not None:
        if (
            existing_task["event_id"] != event_id
            or existing_task["club_id"] != club_id
            or existing_task["assignee_membership_id"] != student_membership_id
            or existing_task["created_by"] != manager_user_id
            or existing_task["status"] != "TODO"
        ):
            raise SeedError(
                f"Existing demo task {DEMO_TASK_TITLE!r} no longer matches expected scenario; "
                f"{DEMO_RESET_HINT}"
            )
    else:
        connection.execute(
            sa.text(
                "INSERT INTO event_tasks "
                "(event_id, club_id, assignee_membership_id, created_by, title, description, "
                "status, due_at, version, completed_at, created_at, updated_at) "
                "VALUES (:event_id, :club_id, :assignee_membership_id, :created_by, :title, "
                ":description, 'TODO', :due_at, 0, NULL, :now, :now)"
            ),
            {
                "event_id": event_id,
                "club_id": club_id,
                "assignee_membership_id": student_membership_id,
                "created_by": manager_user_id,
                "title": DEMO_TASK_TITLE,
                "description": (
                    "Kiểm tra danh sách người tham gia và bảng chỉ dẫn chào mừng trước khi sự kiện bắt đầu."
                ),
                "due_at": cancellation_deadline_at,
                "now": utc_now,
            },
        )


def _validate_existing_demo_registration(
    connection: sa.Connection,
    *,
    event_id: int,
    student_user_id: int,
    expected_count: int,
    capacity: int,
) -> None:
    """Fail closed if an existing demo event has missing or inconsistent registration data."""
    student_count = int(
        connection.scalar(
            sa.text(
                "SELECT COUNT(*) FROM event_registrations "
                "WHERE event_id = :event_id AND user_id = :user_id AND status = 'REGISTERED'"
            ),
            {"event_id": event_id, "user_id": student_user_id},
        )
        or 0
    )
    actual_count = int(
        connection.scalar(
            sa.text(
                "SELECT COUNT(*) FROM event_registrations "
                "WHERE event_id = :event_id AND status = 'REGISTERED'"
            ),
            {"event_id": event_id},
        )
        or 0
    )
    if (
        student_count != 1
        or expected_count != actual_count
        or actual_count <= 0
        or actual_count > capacity
    ):
        raise SeedError(
            f"Existing demo event {DEMO_EVENT_TITLE!r} has inconsistent registration state; "
            f"{DEMO_RESET_HINT}"
        )


def _ensure_club_request(
    connection: sa.Connection,
    *,
    requester_user_id: int,
    reviewed_by: int | None,
    name: str,
    category: str,
    description: str,
    status: str,
    review_note: str | None,
    now: datetime,
) -> None:
    existing = connection.scalar(
        sa.text("SELECT id FROM club_creation_requests WHERE proposed_name = :name LIMIT 1"),
        {"name": name},
    )
    if existing is not None:
        return
    reviewed_at = now if status in {"APPROVED", "REJECTED"} else None
    connection.execute(
        sa.text(
            "INSERT INTO club_creation_requests "
            "(requested_by, reviewed_by, proposed_name, category, mission, initial_plan, "
            "status, rejection_reason, reviewed_at, created_at, updated_at) "
            "VALUES (:requested_by, :reviewed_by, :proposed_name, :category, :mission, "
            ":initial_plan, :status, :rejection_reason, :reviewed_at, :created_at, :updated_at)"
        ),
        {
            "requested_by": requester_user_id,
            "reviewed_by": reviewed_by,
            "proposed_name": name,
            "category": category,
            "mission": description,
            "initial_plan": "Tổ chức sinh hoạt định kỳ hàng tháng và sự kiện kết nối sinh viên.",
            "status": status,
            "rejection_reason": review_note,
            "reviewed_at": reviewed_at,
            "created_at": now - timedelta(days=2),
            "updated_at": now,
        },
    )


def _ensure_membership_application(
    connection: sa.Connection,
    *,
    club_id: int,
    user_id: int,
    reviewed_by: int | None,
    status: str,
    motivation: str,
    rejection_reason: str | None,
    now: datetime,
) -> int:
    existing = connection.scalar(
        sa.text(
            "SELECT id FROM membership_applications "
            "WHERE club_id = :club_id AND user_id = :user_id AND status = :status LIMIT 1"
        ),
        {"club_id": club_id, "user_id": user_id, "status": status},
    )
    if existing is not None:
        return int(existing)
    reviewed_at = now if status in {"APPROVED", "REJECTED"} else None
    res = connection.execute(
        sa.text(
            "INSERT INTO membership_applications "
            "(club_id, user_id, reviewed_by, status, motivation, rejection_reason, "
            "reviewed_at, created_at) "
            "VALUES (:club_id, :user_id, :reviewed_by, :status, :motivation, :rejection_reason, "
            ":reviewed_at, :created_at)"
        ),
        {
            "club_id": club_id,
            "user_id": user_id,
            "reviewed_by": reviewed_by,
            "status": status,
            "motivation": motivation,
            "rejection_reason": rejection_reason,
            "reviewed_at": reviewed_at,
            "created_at": now - timedelta(days=3),
        },
    )
    return int(res.lastrowid)


def _ensure_event_registration(
    connection: sa.Connection,
    *,
    event_id: int,
    user_id: int,
    now: datetime,
) -> None:
    existing = connection.scalar(
        sa.text(
            "SELECT id FROM event_registrations "
            "WHERE event_id = :event_id AND user_id = :user_id LIMIT 1"
        ),
        {"event_id": event_id, "user_id": user_id},
    )
    if existing is not None:
        return
    ev = (
        connection.execute(
            sa.text("SELECT capacity, registration_count FROM events WHERE id = :id LIMIT 1"),
            {"id": event_id},
        )
        .mappings()
        .first()
    )
    if ev is None or int(ev["registration_count"]) >= int(ev["capacity"]):
        return
    connection.execute(
        sa.text(
            "INSERT INTO event_registrations "
            "(event_id, user_id, status, registered_at, cancelled_at, cancellation_reason) "
            "VALUES (:event_id, :user_id, 'REGISTERED', :now, NULL, NULL)"
        ),
        {"event_id": event_id, "user_id": user_id, "now": now},
    )
    connection.execute(
        sa.text(
            "UPDATE events SET registration_count = ("
            "SELECT COUNT(*) FROM event_registrations "
            "WHERE event_id = :event_id AND status = 'REGISTERED'"
            "), version = version + 1, updated_at = :now WHERE id = :event_id"
        ),
        {"event_id": event_id, "now": now},
    )


def _ensure_notification(
    connection: sa.Connection,
    *,
    user_id: int,
    notif_type: str,
    safe_summary: str,
    is_read: bool,
    now: datetime,
) -> None:
    existing = connection.scalar(
        sa.text(
            "SELECT id FROM notifications "
            "WHERE user_id = :user_id AND safe_summary = :summary LIMIT 1"
        ),
        {"user_id": user_id, "summary": safe_summary},
    )
    if existing is not None:
        return
    connection.execute(
        sa.text(
            "INSERT INTO notifications "
            "(user_id, type, resource_type, resource_id, safe_summary, read_at, created_at, purge_after) "
            "VALUES (:user_id, :type, 'DEMO', 1, :safe_summary, :read_at, :created_at, :purge_after)"
        ),
        {
            "user_id": user_id,
            "type": notif_type,
            "safe_summary": safe_summary,
            "read_at": now if is_read else None,
            "created_at": now,
            "purge_after": now + timedelta(days=90),
        },
    )


def _ensure_rich_demo_account_data(
    connection: sa.Connection,
    *,
    admin_user_id: int,
    manager_user_id: int,
    student_user_id: int,
    primary_club_id: int,
    student_membership_id: int,
    utc_now: datetime,
) -> None:
    """Populate rich demo records for the quick-login demo accounts without breaking invariants."""
    clubs_by_name = {
        row["name"]: int(row["id"])
        for row in connection.execute(
            sa.text("SELECT id, name FROM clubs WHERE status = 'ACTIVE'")
        ).mappings()
    }

    green_club_id = clubs_by_name.get("Hội Xanh Học đường")
    media_club_id = clubs_by_name.get("Câu lạc bộ Kể chuyện Hình ảnh")
    youth_club_id = clubs_by_name.get("Câu lạc bộ Truyền thông Trẻ")
    music_club_id = clubs_by_name.get("Câu lạc bộ Âm nhạc Sinh viên")
    debate_club_id = clubs_by_name.get("Câu lạc bộ Tranh biện Mở")

    alex_green_membership_id: int | None = None
    if green_club_id is not None:
        alex_green_membership_id = _ensure_active_membership(
            connection,
            club_id=green_club_id,
            user_id=manager_user_id,
            role="MANAGER",
            joined_at=utc_now - timedelta(days=20),
            source_application_id=None,
        )
        student_green_app_id = _ensure_membership_application(
            connection,
            club_id=green_club_id,
            user_id=student_user_id,
            reviewed_by=manager_user_id,
            status="APPROVED",
            motivation="Mong muốn tham gia các chiến dịch bảo vệ môi trường khuôn viên trường.",
            rejection_reason=None,
            now=utc_now - timedelta(days=10),
        )
        _ensure_active_membership(
            connection,
            club_id=green_club_id,
            user_id=student_user_id,
            role="MEMBER",
            joined_at=utc_now - timedelta(days=9),
            source_application_id=student_green_app_id,
        )

    if media_club_id is not None:
        alex_media_app_id = _ensure_membership_application(
            connection,
            club_id=media_club_id,
            user_id=manager_user_id,
            reviewed_by=admin_user_id,
            status="APPROVED",
            motivation="Đóng góp kỹ năng quay dựng và truyền thông sự kiện liên câu lạc bộ.",
            rejection_reason=None,
            now=utc_now - timedelta(days=12),
        )
        _ensure_active_membership(
            connection,
            club_id=media_club_id,
            user_id=manager_user_id,
            role="MEMBER",
            joined_at=utc_now - timedelta(days=11),
            source_application_id=alex_media_app_id,
        )

    if youth_club_id is not None:
        _ensure_membership_application(
            connection,
            club_id=youth_club_id,
            user_id=manager_user_id,
            reviewed_by=None,
            status="PENDING",
            motivation="Muốn kết nối hoạt động truyền thông giữa Câu lạc bộ Robotics và Truyền thông Trẻ.",
            rejection_reason=None,
            now=utc_now - timedelta(days=1),
        )

    if music_club_id is not None:
        _ensure_membership_application(
            connection,
            club_id=music_club_id,
            user_id=student_user_id,
            reviewed_by=None,
            status="PENDING",
            motivation="Đăng ký tham gia ban acoustic biểu diễn trong các ngày hội sinh viên.",
            rejection_reason=None,
            now=utc_now - timedelta(days=1),
        )

    if debate_club_id is not None:
        _ensure_membership_application(
            connection,
            club_id=debate_club_id,
            user_id=student_user_id,
            reviewed_by=admin_user_id,
            status="REJECTED",
            motivation="Muốn thử sức ở đội tuyển tranh biện học kỳ này.",
            rejection_reason="Đợt tuyển thành viên kỳ này đã đủ chỉ tiêu, hẹn bạn đợt tiếp theo.",
            now=utc_now - timedelta(days=5),
        )

    _ensure_club_request(
        connection,
        requester_user_id=manager_user_id,
        reviewed_by=None,
        name="Câu lạc bộ AI & Dữ liệu Ứng dụng",
        category="Công nghệ",
        description="Cộng đồng nghiên cứu và thực hành trí tuệ nhân tạo ứng dụng cho sinh viên.",
        status="PENDING",
        review_note=None,
        now=utc_now - timedelta(days=1),
    )
    _ensure_club_request(
        connection,
        requester_user_id=manager_user_id,
        reviewed_by=admin_user_id,
        name="Câu lạc bộ Trò chơi Điện tử Cổ điển",
        category="Giải trí",
        description="Không gian giao lưu thiết kế và trải nghiệm game retro cuối tuần.",
        status="REJECTED",
        review_note="Cần bổ sung kế hoạch hoạt động học thuật và người cố vấn chuyên môn.",
        now=utc_now - timedelta(days=6),
    )
    _ensure_club_request(
        connection,
        requester_user_id=student_user_id,
        reviewed_by=None,
        name="Câu lạc bộ Nhiếp ảnh Đường phố",
        category="Nghệ thuật",
        description="Tổ chức workshop chụp ảnh phóng sự và triển lãm ảnh sinh viên hàng quý.",
        status="PENDING",
        review_note=None,
        now=utc_now - timedelta(hours=12),
    )

    open_events = list(
        connection.execute(
            sa.text(
                "SELECT id, club_id, title, starts_at FROM events "
                "WHERE status = 'PUBLISHED' AND visibility = 'PUBLIC_STUDENTS' "
                "AND registration_count < capacity AND starts_at > :now "
                "ORDER BY starts_at ASC LIMIT 5"
            ),
            {"now": utc_now},
        ).mappings()
    )
    for ev in open_events[:2]:
        _ensure_event_registration(
            connection,
            event_id=int(ev["id"]),
            user_id=manager_user_id,
            now=utc_now - timedelta(hours=6),
        )
    for ev in open_events[:2]:
        _ensure_event_registration(
            connection,
            event_id=int(ev["id"]),
            user_id=student_user_id,
            now=utc_now - timedelta(hours=5),
        )

    primary_ev = (
        connection.execute(
            sa.text(
                "SELECT id, club_id FROM events "
                "WHERE club_id = :club_id AND status = 'PUBLISHED' "
                "ORDER BY id DESC LIMIT 1"
            ),
            {"club_id": primary_club_id},
        )
        .mappings()
        .first()
    )
    if primary_ev is not None:
        extra_task_title = "Tổng hợp danh sách khách mời và tài liệu phát tay"
        if (
            connection.scalar(
                sa.text(
                    "SELECT id FROM event_tasks WHERE event_id = :event_id AND title = :title LIMIT 1"
                ),
                {"event_id": int(primary_ev["id"]), "title": extra_task_title},
            )
            is None
        ):
            connection.execute(
                sa.text(
                    "INSERT INTO event_tasks "
                    "(event_id, club_id, assignee_membership_id, created_by, title, description, "
                    "status, due_at, version, completed_at, created_at, updated_at) "
                    "VALUES (:event_id, :club_id, :assignee_membership_id, :created_by, :title, "
                    ":description, 'IN_PROGRESS', :due_at, 0, NULL, :now, :now)"
                ),
                {
                    "event_id": int(primary_ev["id"]),
                    "club_id": int(primary_ev["club_id"]),
                    "assignee_membership_id": student_membership_id,
                    "created_by": manager_user_id,
                    "title": extra_task_title,
                    "description": "Chuẩn bị bản in danh sách check-in và tài liệu hướng dẫn người tham gia.",
                    "due_at": utc_now + timedelta(days=5),
                    "now": utc_now,
                },
            )

    if alex_green_membership_id is not None and green_club_id is not None:
        green_ev = (
            connection.execute(
                sa.text("SELECT id FROM events WHERE club_id = :club_id ORDER BY id ASC LIMIT 1"),
                {"club_id": green_club_id},
            )
            .mappings()
            .first()
        )
        if green_ev is not None:
            alex_task_title = "Điều phối đội tình nguyện viên điểm thu gom xanh"
            if (
                connection.scalar(
                    sa.text(
                        "SELECT id FROM event_tasks WHERE event_id = :event_id AND title = :title LIMIT 1"
                    ),
                    {"event_id": int(green_ev["id"]), "title": alex_task_title},
                )
                is None
            ):
                connection.execute(
                    sa.text(
                        "INSERT INTO event_tasks "
                        "(event_id, club_id, assignee_membership_id, created_by, title, description, "
                        "status, due_at, version, completed_at, created_at, updated_at) "
                        "VALUES (:event_id, :club_id, :assignee_membership_id, :created_by, :title, "
                        ":description, 'TODO', :due_at, 0, NULL, :now, :now)"
                    ),
                    {
                        "event_id": int(green_ev["id"]),
                        "club_id": green_club_id,
                        "assignee_membership_id": alex_green_membership_id,
                        "created_by": manager_user_id,
                        "title": alex_task_title,
                        "description": "Phân công lịch trực cho các nhóm sinh viên tham gia chiến dịch.",
                        "due_at": utc_now + timedelta(days=6),
                        "now": utc_now,
                    },
                )

    _ensure_notification(
        connection,
        user_id=admin_user_id,
        notif_type="CLUB_CREATION_REQUEST_SUBMITTED",
        safe_summary="Có đề xuất thành lập câu lạc bộ mới: Câu lạc bộ AI & Dữ liệu Ứng dụng đang chờ duyệt.",
        is_read=False,
        now=utc_now - timedelta(hours=3),
    )
    _ensure_notification(
        connection,
        user_id=admin_user_id,
        notif_type="CLUB_CREATION_REQUEST_SUBMITTED",
        safe_summary="Có đề xuất thành lập câu lạc bộ mới: Câu lạc bộ Nhiếp ảnh Đường phố đang chờ duyệt.",
        is_read=False,
        now=utc_now - timedelta(hours=2),
    )
    _ensure_notification(
        connection,
        user_id=manager_user_id,
        notif_type="MEMBERSHIP_APPLICATION_SUBMITTED",
        safe_summary="Có đơn gia nhập mới gửi tới câu lạc bộ bạn quản lý.",
        is_read=False,
        now=utc_now - timedelta(hours=2),
    )
    _ensure_notification(
        connection,
        user_id=manager_user_id,
        notif_type="TASK_ASSIGNED",
        safe_summary="Bạn có công việc mới: Điều phối đội tình nguyện viên điểm thu gom xanh.",
        is_read=False,
        now=utc_now - timedelta(hours=1),
    )
    _ensure_notification(
        connection,
        user_id=manager_user_id,
        notif_type="EVENT_PUBLISHED",
        safe_summary="Sự kiện Ngày hội Trình diễn Robotics Trực tiếp đã được công bố.",
        is_read=True,
        now=utc_now - timedelta(days=1),
    )
    _ensure_notification(
        connection,
        user_id=student_user_id,
        notif_type="TASK_ASSIGNED",
        safe_summary="Bạn được giao công việc mới: Chuẩn bị bàn check-in sự kiện demo.",
        is_read=False,
        now=utc_now - timedelta(hours=2),
    )
    _ensure_notification(
        connection,
        user_id=student_user_id,
        notif_type="MEMBERSHIP_APPROVED",
        safe_summary="Đơn gia nhập Hội Xanh Học đường của bạn đã được phê duyệt.",
        is_read=False,
        now=utc_now - timedelta(hours=1),
    )
    _ensure_notification(
        connection,
        user_id=student_user_id,
        notif_type="EVENT_REGISTRATION_CONFIRMED",
        safe_summary="Bạn đã đăng ký thành công sự kiện Ngày hội Trình diễn Robotics Trực tiếp.",
        is_read=True,
        now=utc_now - timedelta(days=1),
    )


def main() -> int:
    try:
        database_url = _database_url()
        engine = sa.create_engine(database_url, pool_pre_ping=True)
        try:
            _wait_for_mysql(engine)
            _run_migrations()
            _maybe_seed_demo(engine)
        finally:
            engine.dispose()
        print("SCMS bootstrap completed successfully.", flush=True)
        return 0
    except (RuntimeError, SeedError, SQLAlchemyError) as exc:
        print(f"SCMS bootstrap failed: {exc}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
