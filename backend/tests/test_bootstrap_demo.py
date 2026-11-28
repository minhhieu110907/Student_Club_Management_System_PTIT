from __future__ import annotations

import pytest

from scripts import bootstrap_demo
from scripts.seed import SeedError


class _FakeDialect:
    def __init__(self, name: str = "mysql") -> None:
        self.name = name


class _FakeConnection:
    def __init__(self, scalar_results: list[object]) -> None:
        self._scalar_results = list(scalar_results)

    def __enter__(self) -> _FakeConnection:
        return self

    def __exit__(self, *_args: object) -> None:
        return None

    def scalar(self, *_args: object, **_kwargs: object) -> object:
        return self._scalar_results.pop(0) if self._scalar_results else None


class _FakeEngine:
    def __init__(self, scalar_results: list[object], *, dialect: str = "mysql") -> None:
        self.dialect = _FakeDialect(dialect)
        self._scalar_results = scalar_results

    def connect(self) -> _FakeConnection:
        return _FakeConnection(self._scalar_results)

    def begin(self) -> _FakeConnection:
        return _FakeConnection(self._scalar_results)


def test_bootstrap_skips_seed_when_flag_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SCMS_ALLOW_DEMO_SEED", "0")
    monkeypatch.setenv("SCMS_ENV", "demo")
    called = False

    def fail_if_called(*_args: object, **_kwargs: object) -> object:
        nonlocal called
        called = True
        return {}

    monkeypatch.setattr(bootstrap_demo, "_seed", fail_if_called)
    bootstrap_demo._maybe_seed_demo(_FakeEngine([]))
    assert called is False


def test_bootstrap_refuses_seed_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SCMS_ALLOW_DEMO_SEED", "1")
    monkeypatch.setenv("SCMS_ENV", "production")
    with pytest.raises(SeedError, match="development, demo, or test"):
        bootstrap_demo._maybe_seed_demo(_FakeEngine([]))


def test_bootstrap_skips_seed_when_database_already_has_non_demo_data(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SCMS_ALLOW_DEMO_SEED", "1")
    monkeypatch.setenv("SCMS_ENV", "demo")
    called = False

    def fail_if_called(*_args: object, **_kwargs: object) -> object:
        nonlocal called
        called = True
        return {}

    monkeypatch.setattr(bootstrap_demo, "_seed", fail_if_called)
    # First scalar query (`SELECT 1 FROM users LIMIT 1`) returns 1 (existing non-demo user)
    bootstrap_demo._maybe_seed_demo(_FakeEngine([1, None]))
    assert called is False


def test_bootstrap_requires_demo_password_or_hash(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SCMS_ALLOW_DEMO_SEED", "1")
    monkeypatch.setenv("SCMS_ENV", "demo")
    monkeypatch.delenv("SCMS_DEMO_PASSWORD_HASH", raising=False)
    monkeypatch.delenv("SCMS_DEMO_PASSWORD", raising=False)
    with pytest.raises(SeedError, match="SCMS_DEMO_PASSWORD_HASH or SCMS_DEMO_PASSWORD"):
        bootstrap_demo._maybe_seed_demo(_FakeEngine([None, None]))


class _RecordingResult:
    def __init__(self, lastrowid: int) -> None:
        self.lastrowid = lastrowid


class _RecordingConnection:
    def __init__(self, scalar_results: list[object]) -> None:
        self._scalar_results = list(scalar_results)
        self.executed: list[tuple[str, dict[str, object]]] = []
        self._next_id = 100

    def scalar(self, statement: object, params: dict[str, object] | None = None) -> object:
        return self._scalar_results.pop(0) if self._scalar_results else None

    def execute(
        self,
        statement: object,
        params: dict[str, object] | None = None,
    ) -> _RecordingResult:
        sql = str(statement)
        self.executed.append((sql, dict(params or {})))
        self._next_id += 1
        return _RecordingResult(self._next_id)


def test_ensure_login_demo_accounts_provisions_memberships_event_registration_and_task(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SCMS_DEMO_PASSWORD_HASH", "$argon2id$v=19$m=65536,t=3,p=4$demo$hash")
    connection = _RecordingConnection(
        [
            None,  # admin user missing
            None,  # alex user missing
            None,  # student user missing
            42,  # Robotics Collective club id
            None,  # alex membership missing
            None,  # student membership missing
            None,  # upcoming demo event missing
            None,  # student registration missing
            None,  # student task missing
        ]
    )

    bootstrap_demo._ensure_login_demo_accounts(connection)  # type: ignore[arg-type]

    sql_statements = [sql for sql, _params in connection.executed]
    assert sum(1 for sql in sql_statements if sql.startswith("INSERT INTO users")) == 3
    assert sum(1 for sql in sql_statements if sql.startswith("INSERT INTO club_memberships")) == 2
    assert sum(1 for sql in sql_statements if sql.startswith("INSERT INTO events")) == 1
    assert (
        sum(1 for sql in sql_statements if sql.startswith("INSERT INTO event_registrations")) == 1
    )
    assert sum(1 for sql in sql_statements if sql.startswith("UPDATE events")) == 1
    assert sum(1 for sql in sql_statements if sql.startswith("INSERT INTO event_tasks")) == 1


def test_ensure_login_demo_accounts_is_idempotent_when_rows_exist(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SCMS_DEMO_PASSWORD_HASH", "$argon2id$v=19$m=65536,t=3,p=4$demo$hash")
    connection = _RecordingConnection(
        [
            1,  # admin exists
            2,  # alex exists
            3,  # student exists
            42,  # Robotics Collective club id
            10,  # alex membership exists
            11,  # student membership exists
            20,  # upcoming demo event exists
            30,  # student registration exists
            40,  # student task exists
        ]
    )

    bootstrap_demo._ensure_login_demo_accounts(connection)  # type: ignore[arg-type]

    assert connection.executed == []
