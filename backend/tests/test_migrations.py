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

    assert {"users", "email_verification_tokens"} <= _tables(sqlite_url)
    engine = sa.create_engine(sqlite_url.replace("+aiosqlite", ""))
    try:
        inspector = sa.inspect(engine)
        users = {c["name"]: c for c in inspector.get_columns("users")}
        tokens = {c["name"] for c in inspector.get_columns("email_verification_tokens")}
    finally:
        engine.dispose()
    assert {"id", "email", "password_hash", "email_verified_at", "created_at"} <= set(users)
    assert users["email_verified_at"]["nullable"] is True
    assert isinstance(users["id"]["type"], sa.CHAR)
    assert tokens == {"id", "user_id", "token_hash", "expires_at", "used_at", "created_at"}


def test_migrations_roll_back_and_reapply(sqlite_url: str) -> None:
    config = _alembic_config()
    command.upgrade(config, "head")

    command.downgrade(config, "base")
    assert _tables(sqlite_url) == {"alembic_version"}

    command.upgrade(config, "head")
    assert {"users", "email_verification_tokens"} <= _tables(sqlite_url)


def test_uuid_migration_refuses_to_convert_existing_integer_users(sqlite_url: str) -> None:
    config = _alembic_config()
    command.upgrade(config, "ccc4afceaf9f")
    engine = sa.create_engine(sqlite_url.replace("+aiosqlite", ""))
    with engine.begin() as conn:
        conn.execute(
            sa.text(
                "INSERT INTO users (email, is_admin, created_at) "
                "VALUES ('old@dal.ca', 0, CURRENT_TIMESTAMP)"
            )
        )
    engine.dispose()

    with pytest.raises(RuntimeError, match="users has 1 row"):
        command.upgrade(config, "head")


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

    assert "ALTER TABLE users MODIFY id CHAR(32) NOT NULL" in up.getvalue()
    assert "CREATE TABLE email_verification_tokens" in up.getvalue()
    assert "DROP TABLE email_verification_tokens" in down.getvalue()
    assert "ALTER TABLE users MODIFY id INTEGER NOT NULL AUTO_INCREMENT" in down.getvalue()
    assert "DROP TABLE users" in down.getvalue()
