from functools import lru_cache
from zoneinfo import ZoneInfo

from pydantic_settings import BaseSettings, SettingsConfigDict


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

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)


@lru_cache
def get_settings() -> Settings:
    return Settings()
