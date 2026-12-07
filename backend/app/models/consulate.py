from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Consulate(Base):
    """The consulate or high commission shown for a student's home country (#64)."""

    __tablename__ = "consulates"

    id: Mapped[int] = mapped_column(primary_key=True)
    # ISO 3166-1 alpha-2, matched against the profile's home_country (no FK on purpose).
    country_code: Mapped[str] = mapped_column(String(2), unique=True)
    country_name: Mapped[str] = mapped_column(String(100))
    office_name: Mapped[str] = mapped_column(String(255))
    city: Mapped[str] = mapped_column(String(100))
    address: Mapped[str] = mapped_column(String(255))
    phone: Mapped[str] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(255))
    official_url: Mapped[str] = mapped_column(String(500))
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    is_active: Mapped[bool] = mapped_column(default=True)
    # A4: the last admin save. Once set, the seed loader leaves the row alone.
    updated_at: Mapped[datetime | None] = mapped_column(DateTime)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
