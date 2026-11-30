from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
import sqlalchemy as sa

from app.db import model_registry as _model_registry  # noqa: F401
from app.db.base import Base
from scripts import bootstrap_demo
from scripts.seed import EXPECTED_COUNTS, SeedError, _seed

# The rollback schema is reserved for tests that must leave it empty. Every test here either
# rolls back its own transaction or relies on bootstrap rollback, so the schema stays empty.
ROLLBACK_URL = os.getenv("SCMS_SEED_ROLLBACK_URL")
FAKE_DEMO_HASH = "$argon2id$v=19$m=65536,t=3,p=4$ZGVtbw$ZGVtby1ib290c3RyYXAtdGVzdA"

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(
        not ROLLBACK_URL,
        reason="isolated seed rollback database URL is not configured",
    ),
]


@pytest.fixture(autouse=True)
def bootstrap_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SCMS_ENV", "test")
    monkeypatch.setenv("SCMS_ALLOW_DEMO_SEED", "1")
    monkeypatch.setenv("SCMS_DEMO_PASSWORD_HASH", FAKE_DEMO_HASH)
    monkeypatch.delenv("SCMS_SEED_FAIL_AFTER_TABLE", raising=False)


@pytest.fixture
def engine() -> Iterator[sa.Engine]:
    assert ROLLBACK_URL is not None
    engine = sa.create_engine(ROLLBACK_URL, pool_pre_ping=True)
    try:
        yield engine
    finally:
        engine.dispose()


def _utc_now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None, microsecond=0)


def _counts(connection: sa.Connection) -> dict[str, int]:
    return {
        name: connection.scalar(sa.select(sa.func.count()).select_from(Base.metadata.tables[name]))
        for name in EXPECTED_COUNTS
    }


def _assert_schema_empty(engine: sa.Engine) -> None:
    with engine.connect() as connection:
        assert _counts(connection) == {name: 0 for name in EXPECTED_COUNTS}


def _assert_demo_invariants(connection: sa.Connection, now: datetime) -> None:
    manager = (
        connection.execute(
            sa.text("""
            SELECT m.id, m.club_id, m.role, m.status
            FROM club_memberships AS m
            JOIN users AS u ON u.id = m.user_id
            JOIN clubs AS c ON c.id = m.club_id
            WHERE u.email_normalized = 'alex@scms.example.com'
              AND c.name = 'Câu lạc bộ Robotics' AND c.status = 'ACTIVE'
              AND m.status = 'ACTIVE'
        """)
        )
        .mappings()
        .all()
    )
    assert len(manager) == 1
    assert manager[0]["role"] == "MANAGER"
    club_id = manager[0]["club_id"]

    student = (
        connection.execute(
            sa.text("""
            SELECT m.id, m.role, a.status AS application_status,
                   reviewer.email_normalized AS reviewer_email
            FROM club_memberships AS m
            JOIN users AS u ON u.id = m.user_id
            JOIN membership_applications AS a
              ON a.id = m.source_application_id
             AND a.club_id = m.club_id
             AND a.user_id = m.user_id
            JOIN users AS reviewer ON reviewer.id = a.reviewed_by
            WHERE u.email_normalized = 'student@scms.example.com'
              AND m.club_id = :club_id AND m.status = 'ACTIVE'
        """),
            {"club_id": club_id},
        )
        .mappings()
        .all()
    )
    assert len(student) == 1
    assert student[0]["role"] == "MEMBER"
    assert student[0]["application_status"] == "APPROVED"
    assert student[0]["reviewer_email"] == "alex@scms.example.com"

    event = (
        connection.execute(
            sa.text("""
            SELECT * FROM events
            WHERE club_id = :club_id AND title = 'Ngày hội Trình diễn Robotics Trực tiếp'
        """),
            {"club_id": club_id},
        )
        .mappings()
        .all()
    )
    assert len(event) == 1
    demo_event = event[0]
    assert demo_event["status"] == "PUBLISHED"
    assert demo_event["visibility"] == "PUBLIC_STUDENTS"
    assert demo_event["registration_opens_at"] <= now <= demo_event["registration_closes_at"]
    assert demo_event["registration_closes_at"] <= demo_event["ends_at"]
    assert demo_event["cancellation_deadline_at"] <= demo_event["starts_at"]
    assert demo_event["starts_at"] > now
    assert 1 <= demo_event["registration_count"] <= demo_event["capacity"]

    count_mismatches = connection.scalar(
        sa.text("""
            SELECT COUNT(*) FROM events AS e
            WHERE e.registration_count <> (
                SELECT COUNT(*) FROM event_registrations AS r
                WHERE r.event_id = e.id AND r.status = 'REGISTERED'
            )
        """)
    )
    assert count_mismatches == 0

    invalid_demo_tasks = connection.scalar(
        sa.text("""
            SELECT COUNT(*) FROM event_tasks AS t
            JOIN events AS e ON e.id = t.event_id
            LEFT JOIN club_memberships AS assignee ON assignee.id = t.assignee_membership_id
            LEFT JOIN club_memberships AS creator
              ON creator.user_id = t.created_by
             AND creator.club_id = t.club_id
             AND creator.status = 'ACTIVE'
             AND creator.role = 'MANAGER'
            WHERE e.id = :event_id
              AND (
                t.club_id <> e.club_id
                OR assignee.id IS NULL
                OR assignee.club_id <> t.club_id
                OR assignee.status <> 'ACTIVE'
                OR creator.id IS NULL
                OR t.status NOT IN ('TODO', 'IN_PROGRESS')
              )
        """),
        {"event_id": demo_event["id"]},
    )
    assert invalid_demo_tasks == 0
    assert (
        connection.scalar(
            sa.text("SELECT COUNT(*) FROM event_tasks WHERE event_id = :event_id"),
            {"event_id": demo_event["id"]},
        )
        >= 1
    )


def test_bootstrap_demo_scenario_satisfies_invariants_and_is_idempotent(
    engine: sa.Engine,
) -> None:
    now = _utc_now()
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            _seed(connection)
            bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)
            first_counts = _counts(connection)
            _assert_demo_invariants(connection, now)

            bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now + timedelta(hours=1))

            assert _counts(connection) == first_counts
            _assert_demo_invariants(connection, now)
        finally:
            transaction.rollback()

    _assert_schema_empty(engine)


def test_bootstrap_rejects_existing_demo_event_that_is_no_longer_suitable(
    engine: sa.Engine,
) -> None:
    now = _utc_now()
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            _seed(connection)
            bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)

            with pytest.raises(SeedError, match="no longer suitable"):
                bootstrap_demo._ensure_login_demo_accounts(
                    connection,
                    utc_now=now + timedelta(days=20),
                )
        finally:
            transaction.rollback()

    _assert_schema_empty(engine)


def test_bootstrap_rolls_back_seed_and_demo_rows_when_scenario_fails(
    engine: sa.Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _assert_schema_empty(engine)

    def fail_scenario(*_args: object, **_kwargs: object) -> None:
        raise SeedError("Injected demo scenario failure")

    monkeypatch.setattr(bootstrap_demo, "_ensure_upcoming_demo_scenario", fail_scenario)

    with pytest.raises(SeedError, match="Injected demo scenario failure"):
        bootstrap_demo._maybe_seed_demo(engine)

    _assert_schema_empty(engine)


def test_bootstrap_rejects_existing_member_with_missing_provenance(
    engine: sa.Engine,
) -> None:
    now = _utc_now()
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            _seed(connection)
            bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)
            connection.execute(
                sa.text(
                    "UPDATE club_memberships AS m "
                    "JOIN users AS u ON u.id = m.user_id "
                    "SET m.source_application_id = NULL "
                    "WHERE u.email_normalized = 'student@scms.example.com' AND m.status = 'ACTIVE'"
                )
            )

            with pytest.raises(SeedError, match="APPROVED application"):
                bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)
        finally:
            transaction.rollback()

    _assert_schema_empty(engine)


def test_bootstrap_rejects_existing_demo_registration_with_mismatched_count(
    engine: sa.Engine,
) -> None:
    now = _utc_now()
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            _seed(connection)
            bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)
            connection.execute(
                sa.text(
                    "UPDATE events SET registration_count = 0 "
                    "WHERE title = 'Ngày hội Trình diễn Robotics Trực tiếp'"
                )
            )

            with pytest.raises(SeedError, match="inconsistent registration state"):
                bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)
        finally:
            transaction.rollback()

    _assert_schema_empty(engine)


def test_bootstrap_rejects_existing_demo_task_with_invalid_creator(
    engine: sa.Engine,
) -> None:
    now = _utc_now()
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            _seed(connection)
            bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)
            student_user_id = connection.scalar(
                sa.text("SELECT id FROM users WHERE email_normalized = 'student@scms.example.com'")
            )
            connection.execute(
                sa.text(
                    "UPDATE event_tasks SET created_by = :student_id "
                    "WHERE title = 'Chuẩn bị bàn check-in sự kiện demo'"
                ),
                {"student_id": student_user_id},
            )

            with pytest.raises(SeedError, match="no longer matches expected scenario"):
                bootstrap_demo._ensure_login_demo_accounts(connection, utc_now=now)
        finally:
            transaction.rollback()

    _assert_schema_empty(engine)


def test_concurrent_bootstrap_hits_unique_email_lock_conflict_and_rolls_back(
    engine: sa.Engine,
) -> None:
    """Verify unique-index lock conflict when two transactions insert the same demo user.

    Docker Compose runs a single ``bootstrap`` container before the API starts. If two
    invocations still race on an empty database, the second blocks on ``users.email_normalized``
    and fails/rolls back rather than committing duplicate rows.
    """
    now = _utc_now()
    with engine.connect() as first, engine.connect() as second:
        first_transaction = first.begin()
        try:
            _seed(first)
            bootstrap_demo._ensure_login_demo_accounts(first, utc_now=now)

            second_transaction = second.begin()
            try:
                second.execute(sa.text("SET SESSION innodb_lock_wait_timeout = 1"))
                # The uncommitted first bootstrap is invisible to this consistent read, so the
                # second process attempts the INSERT, waits on the unique email index, and fails.
                with pytest.raises(sa.exc.OperationalError) as exc_info:
                    bootstrap_demo._ensure_demo_user(
                        second,
                        email="admin@scms.example.com",
                        full_name="Concurrent Admin",
                        role="ADMIN",
                        password_hash=FAKE_DEMO_HASH,
                        now=now,
                    )
                assert exc_info.value.orig.args[0] == 1205
            finally:
                second_transaction.rollback()
        finally:
            first_transaction.rollback()

    _assert_schema_empty(engine)
