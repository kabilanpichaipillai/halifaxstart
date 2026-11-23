from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class GuidedApplication(Base):
    """#23: a step-by-step guide for one task (#24: SIN). Content is seeded from guides.json and
    edited without a deploy (A9), so the steps are data, not code."""

    __tablename__ = "guided_applications"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Natural key for the seed loader.
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), unique=True)
    title: Mapped[str] = mapped_column(String(255))
    # Wording the guide page shows around the steps (wireframes pp. 32 and 35).
    back_label: Mapped[str] = mapped_column(String(255))
    finished_message: Mapped[str] = mapped_column(String(255))
    finished_title: Mapped[str] = mapped_column(String(255))
    finished_body: Mapped[list[str]] = mapped_column(JSON, default=list)
    version: Mapped[int] = mapped_column(default=1)
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    steps: Mapped[list["GuideStep"]] = relationship(
        order_by="GuideStep.step_number", cascade="all, delete-orphan"
    )


class GuideStep(Base):
    """One screen of a guide: info, question, checklist or link_out.

    `content_payload` holds everything the screen shows (title, body, source) and, for a
    question, its fixed options. An option's `pause`, `goTo` or `finish` is the branching, so the
    ERD's separate prerequisite_rule isn't needed.
    """

    __tablename__ = "guide_steps"
    __table_args__ = (UniqueConstraint("guide_id", "step_key"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    guide_id: Mapped[int] = mapped_column(ForeignKey("guided_applications.id", ondelete="CASCADE"))
    step_number: Mapped[int]
    # The id the API and saved progress use, e.g. "study-permit".
    step_key: Mapped[str] = mapped_column(String(50))
    step_type: Mapped[str] = mapped_column(String(20))
    content_payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class StudentGuideProgress(Base):
    """Where one student is in one guide. `responses` only ever holds the guide's own option
    values (validated before saving), never a SIN (CLAUDE.md §8)."""

    __tablename__ = "student_guide_progress"
    __table_args__ = (UniqueConstraint("user_id", "guide_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    guide_id: Mapped[int] = mapped_column(ForeignKey("guided_applications.id", ondelete="CASCADE"))
    # A step_key rather than a step FK, so reseeding steps never breaks a saved row.
    current_step: Mapped[str] = mapped_column(String(50))
    responses: Mapped[dict[str, str]] = mapped_column(JSON, default=dict)
    # in_progress | paused | completed
    status: Mapped[str] = mapped_column(String(20))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )
