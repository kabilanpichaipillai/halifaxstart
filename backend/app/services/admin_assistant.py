"""#52b (A7): what admins see of the assistant: today's numbers, the unanswered list, the limit."""

from datetime import UTC, date, datetime, time

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import AssistantUnansweredLog, User
from app.services.assistant_usage import (
    daily_question_limit,
    halifax_day,
    questions_asked_on,
    set_daily_question_limit,
)

# A rough guess in Canadian dollars for one answered question. It is an estimate, not a bill.
COST_PER_QUESTION_CAD = 0.01
# Dollars and cents.
CENT_DIGITS = 2


class UnansweredNotFound(Exception):
    """No unanswered question has that id."""


def _day_start_utc(day: date) -> datetime:
    """Midnight at the start of this Halifax day, as stored timestamps are: UTC, no zone."""
    start = datetime.combine(day, time(0), tzinfo=get_settings().tz)
    return start.astimezone(UTC).replace(tzinfo=None)


async def summary(db: AsyncSession, now: datetime | None = None) -> dict:
    """Today (Halifax) at a glance. Unanswered counts the open questions last asked today."""
    day = halifax_day(now or datetime.now(UTC))
    asked = await questions_asked_on(db, day)
    unanswered = await _open_questions_asked_on(db, day)
    cost = round(int(asked) * COST_PER_QUESTION_CAD, CENT_DIGITS)
    limit = await daily_question_limit(db)
    return {
        "today_asked": asked,
        "today_unanswered": unanswered,
        "estimated_cost_cad": cost,
        "daily_limit": limit,
    }


async def _open_questions_asked_on(db: AsyncSession, day: date) -> int:
    """Unanswered questions not yet addressed whose last ask was on this Halifax day."""
    asked_that_day = AssistantUnansweredLog.last_asked_at >= _day_start_utc(day)
    still_open = AssistantUnansweredLog.is_addressed.is_(False)
    query = select(func.count()).select_from(AssistantUnansweredLog)
    return await db.scalar(query.where(asked_that_day, still_open))


async def list_unanswered(
    db: AsyncSession, include_addressed: bool = False
) -> list[AssistantUnansweredLog]:
    """The most asked first, then the most recent."""
    query = select(AssistantUnansweredLog).order_by(
        AssistantUnansweredLog.occurrence_count.desc(),
        AssistantUnansweredLog.last_asked_at.desc(),
        AssistantUnansweredLog.id,
    )
    if not include_addressed:
        query = query.where(AssistantUnansweredLog.is_addressed.is_(False))
    return list(await db.scalars(query))


async def set_addressed(
    db: AsyncSession, question_id: int, is_addressed: bool
) -> AssistantUnansweredLog:
    row = await db.get(AssistantUnansweredLog, question_id)
    if row is None:
        raise UnansweredNotFound
    row.is_addressed = is_addressed
    await db.commit()
    return row


async def set_limit(db: AsyncSession, limit: int, admin: User) -> int:
    await set_daily_question_limit(db, limit, admin)
    return limit
