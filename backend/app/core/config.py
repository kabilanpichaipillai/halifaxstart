from functools import lru_cache
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import SecretStr, model_validator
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

    # Auth (#4, #5, #6). Short-lived access JWTs; the refresh token lives in an HttpOnly cookie.
    secret_key: str = DEV_SECRET_KEY
    access_token_minutes: int = 15
    # Refresh-token lifetime counted from log in; rotation does not extend it. "Remember me"
    # keeps the student signed in for up to 30 days. Without it the cookie ends with the browser,
    # and the server also caps the token in case the browser restores the session (#5).
    refresh_token_days: int = 30
    session_refresh_hours: int = 24
    # Lockout: this many failed log ins for one email within the window -> 429 (#5).
    login_max_failures: int = 10
    login_window_minutes: int = 15
    # Secure cookies need HTTPS; the course VM is served over plain HTTP for now.
    cookie_secure: bool = False
    verification_token_hours: int = 24
    verification_resend_seconds: int = 60
    # Password reset (#9): the link works once for 1 hour (Q7 default). A repeat request for the
    # same email inside the cooldown sends nothing but still gets the same 202.
    reset_token_hours: int = 1
    reset_request_cooldown_seconds: int = 60

    # Hour of the day (Halifax time, 0-23) the scheduler sends deadline reminders (#60).
    reminder_hour: int = 8

    # Base URL of the student web app, used to build links in emails (/verify-email?token=...).
    frontend_url: str = "http://localhost:5173"

    # "Continue with Google" (#10), an OAuth web client from Google Cloud Console. Without a
    # client id the button sends the student back with "Google sign-in isn't available".
    google_client_id: str | None = None
    google_client_secret: str | None = None
    # Must match an "Authorized redirect URI" on the Google client. Defaults to the callback
    # behind the web app's /api proxy: {frontend_url}/api/v1/auth/google/callback.
    google_redirect_uri: str | None = None

    # Outgoing email. With no SMTP_HOST, emails are skipped (a warning is logged, never the link).
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_starttls: bool = True
    email_from: str = "HfxStart <no-reply@hfxstart.local>"

    # Ask answers (#47). "keyword" needs nothing extra, so tests and CI never call a model.
    # "openrouter" needs OPENROUTER_API_KEY and ASSISTANT_MODEL; without them keyword is used.
    llm_provider: Literal["canned", "keyword", "openrouter"] = "keyword"
    # #52: questions per student per Halifax day; the next one gets 429 until midnight.
    assistant_daily_limit: int = 30
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    # SecretStr so the key never shows up in a repr, a traceback or a log line.
    openrouter_api_key: SecretStr | None = None
    # No default on purpose: free model names change. Pick one ending in ":free" on
    # https://openrouter.ai/models.
    assistant_model: str = ""
    # The model's whole budget, a 5xx retry included, so answers arrive in about 6 s (#47, #190).
    # Past it the student gets the keyword answer instead.
    assistant_timeout_seconds: float = 5

    # #15 address suggestions: a Photon (OpenStreetMap) instance. Empty turns suggestions off;
    # students can still save the address they type.
    address_search_url: str | None = "https://photon.komoot.io"
    address_search_timeout_seconds: float = 3

    @property
    def openrouter_configured(self) -> bool:
        key = self.openrouter_api_key.get_secret_value() if self.openrouter_api_key else ""
        return bool(key.strip() and self.assistant_model.strip())

    @model_validator(mode="after")
    def _require_real_secret(self) -> "Settings":
        if self.environment not in {"local", "test"} and self.secret_key == DEV_SECRET_KEY:
            raise ValueError("SECRET_KEY must be set outside local development")
        return self

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @property
    def google_callback_url(self) -> str:
        return self.google_redirect_uri or (
            f"{self.frontend_url.rstrip('/')}/api/v1/auth/google/callback"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
