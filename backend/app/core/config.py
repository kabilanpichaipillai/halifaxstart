from functools import lru_cache
from zoneinfo import ZoneInfo

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Only for local development and tests; any other environment must set SECRET_KEY.
DEV_SECRET_KEY = "dev-only-insecure-secret-key-change-me"


class Settings(BaseSettings):
    """Application settings, read from environment variables or a local .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "HfxStart API"
    environment: str = "local"
    debug: bool = False

    # MySQL 8 via aiomysql. Local default is the docker-compose `db` service; the course databases
    # (DEVINT / TEST / PRODUCTION on db-5308.cs.dal.ca) are set through DATABASE_URL in .env.
    database_url: str = "mysql+aiomysql://hfxstart:hfxstart@localhost:3306/hfxstart?charset=utf8mb4"

    # Origins allowed to call the API (React student app and admin console).
    cors_origins: list[str] = ["http://localhost:5173"]

    # All deadlines, daily limits and scheduled jobs run on Halifax time (PRD Q17).
    timezone: str = "America/Halifax"

    # Auth (#4, #6). Short-lived access JWTs; the refresh token lives in an HttpOnly cookie.
    secret_key: str = DEV_SECRET_KEY
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    # Secure cookies need HTTPS; the course VM is served over plain HTTP for now.
    cookie_secure: bool = False
    verification_token_hours: int = 24
    verification_resend_seconds: int = 60

    # Base URL of the student web app, used to build links in emails (/verify-email?token=...).
    frontend_url: str = "http://localhost:5173"

    # Outgoing email. With no SMTP_HOST, emails are skipped (a warning is logged, never the link).
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_starttls: bool = True
    email_from: str = "HfxStart <no-reply@hfxstart.local>"

    @model_validator(mode="after")
    def _require_real_secret_outside_dev(self) -> "Settings":
        if self.environment not in {"local", "test"} and self.secret_key == DEV_SECRET_KEY:
            raise ValueError("SECRET_KEY must be set outside local development")
        return self

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)


@lru_cache
def get_settings() -> Settings:
    return Settings()
