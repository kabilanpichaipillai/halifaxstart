from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.clock import utcnow
from app.core.url_tokens import generate_url_token
from app.models.base import Base

UNSUBSCRIBE_TOKEN_LENGTH = 64


def new_unsubscribe_token() -> str:
    return generate_url_token()


class NotificationSettings(Base):
    """A student's three email switches (#62). No row means every switch is on.

    #60 only reads `deadline_reminders`; the settings page, the other two switches and one-click
    unsubscribe with `unsubscribe_token` (RFC 8058) come with #61 and #62.
    """

    __tablename__ = "notification_settings"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    deadline_reminders: Mapped[bool] = mapped_column(default=True)
    next_step_emails: Mapped[bool] = mapped_column(default=True)
    weekly_summary: Mapped[bool] = mapped_column(default=True)
    unsubscribe_token: Mapped[str] = mapped_column(
        String(UNSUBSCRIBE_TOKEN_LENGTH), unique=True, default=new_unsubscribe_token
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )


class ReminderLog(Base):
    """One deadline reminder email (#60), written before it is sent so it is never sent twice.

    Exactly one of `task_id` (a library task) and `personal_task_id` (a personal task) is set.
    Each unique key ignores the rows where its task column is NULL, so together they allow one
    reminder per task, step and due date. A changed due date (new arrival date, edited personal
    task) gets its own reminders.
    """

    __tablename__ = "reminder_log"
    __table_args__ = (
        UniqueConstraint("user_id", "task_id", "days_before", "due_date"),
        UniqueConstraint("personal_task_id", "days_before", "due_date"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    task_id: Mapped[int | None] = mapped_column(
        ForeignKey("tasks.id", ondelete="CASCADE"), index=True
    )
    personal_task_id: Mapped[int | None] = mapped_column(
        ForeignKey("student_task_states.id", ondelete="CASCADE")
    )
    # 7, 3 or 1 (app.services.reminder_rules.REMINDER_DAYS).
    days_before: Mapped[int]
    due_date: Mapped[date] = mapped_column(Date)
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class WeeklySummaryLog(Base):
    """One weekly summary email (#187), written before it is sent, so one per student per week."""

    __tablename__ = "weekly_summary_log"
    __table_args__ = (UniqueConstraint("user_id", "week_of"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # The Monday of the week it was sent for (Halifax time).
    week_of: Mapped[date] = mapped_column(Date)
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
