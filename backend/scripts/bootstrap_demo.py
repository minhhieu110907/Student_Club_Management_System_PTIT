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
DEMO_CLUB_NAME = "Robotics Collective"
DEMO_EVENT_TITLE = "Robotics Collective Live Demo Showcase"
DEMO_TASK_TITLE = "Prepare demo check-in desk"
DEMO_EVENT_CAPACITY = 20
DEMO_EVENT_LEAD_TIME = timedelta(days=14)
DEMO_RESET_HINT = "reset local demo data with `docker compose down -v` and start again"
DEMO_ACCOUNTS = (
    ("admin@scms.example.com", "Demo System Admin", "ADMIN"),
    ("alex@scms.example.com", "Alex Demo Manager", "STUDENT"),
    ("student@scms.example.com", "Demo Student", "STUDENT"),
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
                    "Upcoming demo event for testing registration, tasks, and AI assistant tools."
                ),
                "location": "Innovation Hall A1",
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
                    "Verify participant list and welcome signage before the showcase starts."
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
