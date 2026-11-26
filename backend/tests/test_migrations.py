"""Alembic migrations run on an empty database and roll back cleanly.

Runs against a temporary SQLite file so CI needs no MySQL; the MySQL DDL is checked by rendering
the migrations offline with the MySQL dialect.
"""

import io
from collections.abc import Iterator
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.config import Config

from alembic import command
from app.core.config import get_settings
from app.models import Base

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _alembic_config(output: io.StringIO | None = None) -> Config:
    """Config without alembic.ini, so env.py doesn't reconfigure logging for the test run."""
    config = Config(output_buffer=output)
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return config


@pytest.fixture
def sqlite_url(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[str]:
    url = f"sqlite+aiosqlite:///{(tmp_path / 'migrations.db').as_posix()}"
    # alembic/env.py reads the URL from the app settings.
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    yield url
    get_settings.cache_clear()


def _tables(url: str) -> set[str]:
    engine = sa.create_engine(url.replace("+aiosqlite", ""))
    try:
        return set(sa.inspect(engine).get_table_names())
    finally:
        engine.dispose()


def test_upgrade_on_empty_database_creates_auth_tables(sqlite_url: str) -> None:
    command.upgrade(_alembic_config(), "head")

    assert {"users", "email_tokens", "login_attempts", "refresh_tokens"} <= _tables(sqlite_url)
    engine = sa.create_engine(sqlite_url.replace("+aiosqlite", ""))
    try:
        inspector = sa.inspect(engine)
        users = {c["name"]: c for c in inspector.get_columns("users")}
        tokens = {c["name"] for c in inspector.get_columns("email_tokens")}
        attempts = {c["name"] for c in inspector.get_columns("login_attempts")}
        refresh = {c["name"]: c for c in inspector.get_columns("refresh_tokens")}
    finally:
        engine.dispose()
    assert attempts == {"id", "email", "ip", "attempted_at", "succeeded"}
    assert set(refresh) == {
        "id",
        "user_id",
        "token_hash",
        "remember_me",
        "expires_at",
        "revoked_at",
        "created_at",
    }
    assert refresh["revoked_at"]["nullable"] is True
    assert {"id", "email", "password_hash", "email_verified_at", "created_at"} <= set(users)
    assert users["email_verified_at"]["nullable"] is True
    # Integer ids everywhere, per the team ERD (docs/erd.md).
    assert isinstance(users["id"]["type"], sa.INTEGER)
    assert tokens == {
        "id",
        "user_id",
        "token_hash",
        "purpose",
        "expires_at",
        "used_at",
        "created_at",
    }


def test_upgrade_creates_task_library_tables(sqlite_url: str) -> None:
    command.upgrade(_alembic_config(), "head")

    assert {"places", "tasks", "task_schools", "task_dependencies"} <= _tables(sqlite_url)


def test_upgrade_creates_assistant_conversation_tables(sqlite_url: str) -> None:
    command.upgrade(_alembic_config(), "head")

    assistant_tables = {"conversations", "messages", "assistant_daily_usage", "app_settings"}
    assert assistant_tables | {"assistant_unanswered_log"} <= _tables(sqlite_url)


def test_upgrade_creates_the_notification_tables(sqlite_url: str) -> None:
    command.upgrade(_alembic_config(), "head")

    assert {"notification_settings", "reminder_log", "weekly_summary_log"} <= _tables(sqlite_url)


def test_upgrade_adds_who_last_saved_a_consulate(sqlite_url: str) -> None:
    command.upgrade(_alembic_config(), "head")

    engine = sa.create_engine(sqlite_url.replace("+aiosqlite", ""))
    try:
        columns = {c["name"]: c for c in sa.inspect(engine).get_columns("consulates")}
    finally:
        engine.dispose()
    assert columns["updated_at"]["nullable"] is True
    assert columns["updated_by"]["nullable"] is True


def test_migrations_roll_back_and_reapply(sqlite_url: str) -> None:
    config = _alembic_config()
    command.upgrade(config, "head")

    command.downgrade(config, "base")
    assert _tables(sqlite_url) == {"alembic_version"}

    command.upgrade(config, "head")
    assert {"users", "email_tokens"} <= _tables(sqlite_url)


def test_mysql_ddl_renders_for_upgrade_and_downgrade(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "mysql+aiomysql://user:pw@localhost/hfxstart")
    get_settings.cache_clear()
    try:
        up = io.StringIO()
        command.upgrade(_alembic_config(up), "head", sql=True)
        down = io.StringIO()
        command.downgrade(_alembic_config(down), "head:base", sql=True)
    finally:
        get_settings.cache_clear()

    assert "CREATE TABLE users" in up.getvalue()
    assert "CREATE TABLE email_tokens" in up.getvalue()
    assert "CREATE TABLE refresh_tokens" in up.getvalue()
    assert "DROP TABLE refresh_tokens" in down.getvalue()
    assert "DROP TABLE email_tokens" in down.getvalue()
    assert "DROP TABLE users" in down.getvalue()


def _indexes_backing_foreign_keys() -> set[str]:
    """Indexes whose first column has a foreign key: InnoDB needs them while the key exists."""
    names = set()
    for table in Base.metadata.tables.values():
        fk_columns = {fk.parent.name for fk in table.foreign_keys}
        for index in table.indexes:
            if index.name and next(iter(index.columns)).name in fk_columns:
                names.add(index.name)
    return names


def test_mysql_downgrade_never_drops_an_index_a_foreign_key_needs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # MariaDB refuses with error 1553 (SQLite doesn't care, so only the MySQL DDL shows it);
    # a downgrade must drop the table, which removes its indexes too (#152).
    monkeypatch.setenv("DATABASE_URL", "mysql+aiomysql://user:pw@localhost/hfxstart")
    get_settings.cache_clear()
    try:
        down = io.StringIO()
        command.downgrade(_alembic_config(down), "head:base", sql=True)
    finally:
        get_settings.cache_clear()

    protected = _indexes_backing_foreign_keys()
    assert "ix_email_tokens_user_id" in protected
    dropped = {name for name in protected if f"DROP INDEX {name} " in down.getvalue()}
    assert dropped == set()


def test_upgrade_adds_the_place_admin_fields_and_school_links(sqlite_url: str) -> None:
    command.upgrade(_alembic_config(), "head")

    engine = sa.create_engine(sqlite_url.replace("+aiosqlite", ""))
    try:
        columns = {c["name"]: c for c in sa.inspect(engine).get_columns("places")}
    finally:
        engine.dispose()
    assert {"notes", "updated_at", "updated_by"} <= set(columns)
    assert columns["notes"]["nullable"] is True
    assert columns["updated_at"]["nullable"] is True
    assert columns["updated_by"]["nullable"] is True
    assert "place_schools" in _tables(sqlite_url)
