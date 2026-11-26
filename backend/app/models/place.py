from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Column, DateTime, ForeignKey, String, Table, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base
from app.models.schools import School

# #56 (A2): the schools a place is relevant to. No rows = shown to every school.
place_schools = Table(
    "place_schools",
    Base.metadata,
    Column("place_id", ForeignKey("places.id", ondelete="CASCADE"), primary_key=True),
    Column("school_id", ForeignKey("schools.id", ondelete="CASCADE"), primary_key=True),
)


class Place(Base):
    """An office or location a task sends the student to. The single source of truth for
    addresses and hours (PRD Q10): tasks reference a place instead of copying its details."""

    __tablename__ = "places"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Natural key for the idempotent seed loader.
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    name: Mapped[str] = mapped_column(String(255))
    # service_canada | access_nova_scotia | bank | clinic | school_office | tax_clinic |
    # campus | grocery | pharmacy | other
    type: Mapped[str] = mapped_column(String(30))
    address: Mapped[str | None] = mapped_column(String(255))
    # Edited in A2. {"mon": [{"opens": "08:30", "closes": "16:00"}], ..., "sun": []} in Halifax
    # time (an empty list = closed) and [{"date": "2026-12-25", "name": "Christmas Day"}].
    operating_hours: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    holiday_closures: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON)
    phone: Mapped[str | None] = mapped_column(String(30))
    website: Mapped[str | None] = mapped_column(String(500))
    typical_wait_minutes: Mapped[int | None]
    notes: Mapped[str | None] = mapped_column(Text)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    is_active: Mapped[bool] = mapped_column(default=True)
    # Set on every admin save; the seed loader leaves such rows alone.
    updated_at: Mapped[datetime | None] = mapped_column(DateTime)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    schools: Mapped[list[School]] = relationship(secondary=place_schools)
