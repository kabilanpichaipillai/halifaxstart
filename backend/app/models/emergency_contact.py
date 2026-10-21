from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class EmergencyContact(Base):
    """A tap-to-dial row on the Emergency page (#63)."""

    __tablename__ = "emergency_contacts"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Natural key for the idempotent seed loader.
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    # emergency | campus_security | mental_health | health | police (the page's five sections).
    section: Mapped[str] = mapped_column(String(30))
    name: Mapped[str] = mapped_column(String(255))
    phone: Mapped[str] = mapped_column(String(30))
    sort_order: Mapped[int] = mapped_column(default=0)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    is_active: Mapped[bool] = mapped_column(default=True)
