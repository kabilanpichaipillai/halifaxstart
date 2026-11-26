"""The Monday summary email (#187): tasks left, the next three deadlines and progress."""

# Run by the daily scheduler (app/jobs/reminders.py); it only sends on Mondays. Each summary is
# logged before it is sent and the log has one row per student per week, so running twice, or two
# runs at once, never sends a second one that week.

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import WeeklySummaryLog
from app.services.checklist import load_task_library, student_items
from app.services.email import EmailSender, send_weekly_summary
from app.services.notification_settings import students_to_email, unsubscribe_tokens
from app.services.weekly_summary_rules import (
    WeeklySummary,
    is_summary_day,
    joined_recently,
    summarise,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class _Pending:
    """A summary worked out for one student, as plain values (no ORM objects to expire)."""

    user_id: int
    to: str
    week_of: date
    summary: WeeklySummary


async def send_weekly_summaries(
    db: AsyncSession, sender: EmailSender, now: datetime | None = None
) -> int:
    """On a Monday (Halifax time), send this week's summaries. Returns how many were sent."""
    pending = await _pending_summaries(db, now or datetime.now(UTC))
    tokens = await unsubscribe_tokens(db, {item.user_id for item in pending})
    sent = 0
    for item in pending:
        if await _logged_first(db, item):
            await send_weekly_summary(sender, item.to, item.summary, tokens[item.user_id])
            sent += 1
    # Counts only: email addresses and task titles stay out of the logs.
    logger.info("Weekly summaries: %d sent", sent)
    return sent


async def _logged_first(db: AsyncSession, item: _Pending) -> bool:
    """False when another run logged this week's summary first: it is that run's to send."""
    db.add(WeeklySummaryLog(user_id=item.user_id, week_of=item.week_of))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return False
    return True


async def _pending_summaries(db: AsyncSession, now: datetime) -> list[_Pending]:
    monday = now.astimezone(get_settings().tz).date()
    if not is_summary_day(monday):
        return []
    tasks = await load_task_library(db)
    already_sent = await _sent_this_week(db, monday)
    pending: list[_Pending] = []
    for user, profile in await students_to_email(db, "weekly_summary"):
        if user.id in already_sent or joined_recently(user.created_at, now):
            continue
        summary = summarise(await student_items(db, profile, tasks, monday), monday)
        if summary is not None:
            pending.append(_Pending(user.id, user.email, monday, summary))
    return pending


async def _sent_this_week(db: AsyncSession, monday: date) -> set[int]:
    this_week = WeeklySummaryLog.week_of == monday
    return set(await db.scalars(select(WeeklySummaryLog.user_id).where(this_week)))
