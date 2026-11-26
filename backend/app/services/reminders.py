"""Deadline reminder emails (#60): 7, 3 and 1 day before each task that isn't finished."""

# Run once a day (app/jobs/reminders.py). Each reminder is logged before it is sent and the log
# has a unique key, so running twice, or two runs at once, never sends the same reminder again.

import logging
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import (
    NotificationSettings,
    ReminderLog,
    StudentProfile,
    StudentTaskState,
    Task,
    User,
)
from app.services.checklist import StudentChecklist
from app.services.checklist_rules import due_date
from app.services.email import DeadlineReminder, EmailSender, send_deadline_reminder
from app.services.notification_settings import unsubscribe_tokens
from app.services.onboarding import today_in_halifax
from app.services.reminder_rules import reminder_step

logger = logging.getLogger(__name__)

# Personal tasks have no description of their own; their notes stay out of email.
PERSONAL_TASK_DESCRIPTION = "A task you added to your checklist."


@dataclass(frozen=True)
class _Pending:
    """A reminder worked out for one student, as plain values (no ORM objects to expire)."""

    to: str
    log: dict[str, Any]
    reminder: DeadlineReminder


async def send_due_reminders(
    db: AsyncSession, sender: EmailSender, today: date | None = None
) -> int:
    """Send every reminder due `today` (Halifax time). Returns how many were sent."""
    today = today or today_in_halifax()
    pending = await _pending_reminders(db, today)
    # #186: every reminder has a one-click unsubscribe link.
    tokens = await unsubscribe_tokens(db, {item.log["user_id"] for item in pending})
    sent = 0
    for item in pending:
        db.add(ReminderLog(**item.log))
        try:
            await db.commit()
        except IntegrityError:
            # Another run logged it first: it is that run's to send.
            await db.rollback()
            continue
        token = tokens[item.log["user_id"]]
        await send_deadline_reminder(sender, item.to, item.reminder, token)
        sent += 1
    # Counts only: email addresses and task titles stay out of the logs.
    logger.info("Deadline reminders: %d sent", sent)
    return sent


async def _pending_reminders(db: AsyncSession, today: date) -> list[_Pending]:
    tasks = list(await db.scalars(select(Task).options(selectinload(Task.schools))))
    pending: list[_Pending] = []
    for user, profile in await _students_to_remind(db):
        states = list(
            await db.scalars(select(StudentTaskState).where(StudentTaskState.user_id == user.id))
        )
        already_sent = await _sent_keys(db, user.id)
        checklist = StudentChecklist(profile, tasks, states)
        for log, reminder in _reminders_for(user.id, checklist, today):
            key = (log["task_id"], log["personal_task_id"], log["days_before"], log["due_date"])
            if key not in already_sent:
                pending.append(_Pending(user.email, log, reminder))
    return pending


async def _students_to_remind(db: AsyncSession) -> list[tuple[User, StudentProfile]]:
    """Verified, onboarded students who haven't muted deadline reminders."""
    verified = User.email_verified_at.is_not(None)
    onboarded = StudentProfile.onboarding_completed_at.is_not(None)
    # No settings row means every switch is on.
    reminders_on = or_(
        NotificationSettings.user_id.is_(None), NotificationSettings.deadline_reminders
    )
    query = select(User, StudentProfile).join(StudentProfile, StudentProfile.user_id == User.id)
    query = query.outerjoin(NotificationSettings, NotificationSettings.user_id == User.id)
    rows = await db.execute(query.where(verified, onboarded, reminders_on).order_by(User.id))
    return [(user, profile) for user, profile in rows]


async def _sent_keys(db: AsyncSession, user_id: int) -> set[tuple[Any, ...]]:
    key = (
        ReminderLog.task_id,
        ReminderLog.personal_task_id,
        ReminderLog.days_before,
        ReminderLog.due_date,
    )
    rows = await db.execute(select(*key).where(ReminderLog.user_id == user_id))
    return {tuple(row) for row in rows}


def _reminders_for(
    user_id: int, checklist: StudentChecklist, today: date
) -> Iterator[tuple[dict[str, Any], DeadlineReminder]]:
    """(log fields, email content) for each of the student's tasks due a reminder today."""
    yield from _library_reminders(user_id, checklist, today)
    yield from _personal_reminders(user_id, checklist.personal, today)


def _library_reminders(
    user_id: int, checklist: StudentChecklist, today: date
) -> Iterator[tuple[dict[str, Any], DeadlineReminder]]:
    statuses = checklist.statuses()
    for task in checklist.tasks:
        due = due_date(task, checklist.profile.arrival_date)
        step = reminder_step(due, statuses.get(task.id, "not_started"), today)
        if step is None or due is None:
            continue
        path = f"/tasks/{task.id}"
        reminder = DeadlineReminder(
            task.title, task.short_description, due, (due - today).days, path
        )
        yield _log(user_id, step, due, task_id=task.id), reminder


def _personal_reminders(
    user_id: int, states: list[StudentTaskState], today: date
) -> Iterator[tuple[dict[str, Any], DeadlineReminder]]:
    for state in states:
        due = state.due_date
        step = reminder_step(due, state.status, today)
        if step is None or due is None:
            continue
        title = state.custom_title or "Your task"
        path = f"/tasks/personal/{state.id}"
        reminder = DeadlineReminder(title, PERSONAL_TASK_DESCRIPTION, due, (due - today).days, path)
        yield _log(user_id, step, due, personal_task_id=state.id), reminder


def _log(
    user_id: int,
    step: int,
    due: date,
    task_id: int | None = None,
    personal_task_id: int | None = None,
) -> dict[str, Any]:
    task = dict(task_id=task_id, personal_task_id=personal_task_id)
    return dict(user_id=user_id, days_before=step, due_date=due, **task)
