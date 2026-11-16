from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base
from app.models.schools import School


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
    # #63: a campus row for one school; null = shown to every student (911, 811, ...).
    school_id: Mapped[int | None] = mapped_column(ForeignKey("schools.id", ondelete="CASCADE"))
    sort_order: Mapped[int] = mapped_column(default=0)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    is_active: Mapped[bool] = mapped_column(default=True)
    # A10: the last admin save. Set means the seed loader leaves the row alone from then on.
    updated_at: Mapped[datetime | None] = mapped_column(DateTime)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    school: Mapped[School | None] = relationship()
