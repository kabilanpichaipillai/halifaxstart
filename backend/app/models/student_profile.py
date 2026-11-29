from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class StudentProfile(Base):
    """Onboarding answers (#13). Every answer is nullable because they are saved one screen at a
    time; complete_onboarding checks the required ones."""

    __tablename__ = "student_profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    school_id: Mapped[int | None] = mapped_column(ForeignKey("schools.id"), index=True)
    program: Mapped[str | None] = mapped_column(String(255))
    arrival_date: Mapped[date | None] = mapped_column(Date)
    # ISO 3166-1 alpha-2.
    home_country: Mapped[str | None] = mapped_column(String(2))
    is_international: Mapped[bool | None]
    # #15: optional, Fernet ciphertext only (services/student_address.py); never a prerequisite.
    address_encrypted: Mapped[str | None] = mapped_column(Text)
    # The screen to resume on, e.g. "arrival".
    onboarding_step: Mapped[str] = mapped_column(String(20), default="school")
    onboarding_completed_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )
