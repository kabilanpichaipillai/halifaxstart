from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class StudentTaskState(Base):
    """A student's progress on a library task, or one of their personal tasks (#21).

    Library rows exist only once the student changes a status (no row = not started). Personal
    rows have no task_id and carry their own title, due date and notes; they are private to the
    student (CLAUDE.md §8).
    """

    __tablename__ = "student_task_states"
    # One row per student per library task; personal rows (task_id NULL) are not limited.
    __table_args__ = (UniqueConstraint("user_id", "task_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    task_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    is_personal: Mapped[bool] = mapped_column(default=False)
    custom_title: Mapped[str | None] = mapped_column(String(255))
    # Personal tasks only: library due dates are worked out from the arrival date (#22).
    due_date: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)
    # not_started | in_progress | applied | done
    status: Mapped[str] = mapped_column(String(20), default="not_started")
    # #21: set when marked Done, cleared on undo.
    completed_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )
