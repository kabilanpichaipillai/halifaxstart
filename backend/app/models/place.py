from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Place(Base):
    """An office or location a task sends the student to. The single source of truth for
    addresses and hours (PRD Q10): tasks reference a place instead of copying its details."""

    __tablename__ = "places"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Natural key for the idempotent seed loader.
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    name: Mapped[str] = mapped_column(String(255))
    # government | clinic | bank | campus_office | ...
    type: Mapped[str] = mapped_column(String(30))
    address: Mapped[str | None] = mapped_column(String(255))
    # Edited in A2. {"mon": [{"opens": "08:30", "closes": "16:00"}], ..., "sun": []} in Halifax
    # time (an empty list = closed) and [{"date": "2026-12-25", "name": "Christmas Day"}].
    operating_hours: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    holiday_closures: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON)
    phone: Mapped[str | None] = mapped_column(String(30))
    website: Mapped[str | None] = mapped_column(String(500))
    typical_wait_minutes: Mapped[int | None]
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    is_active: Mapped[bool] = mapped_column(default=True)
