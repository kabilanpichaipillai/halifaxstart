"""#52 (task #115): each student's Ask questions per Halifax day, and the daily limit."""

from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import AssistantDailyUsage, User
from app.services.app_settings import get_positive_int, save_setting

# The app_settings row an admin changes; without it, ASSISTANT_DAILY_LIMIT (default 30) applies.
DAILY_LIMIT_KEY = "assistant_daily_limit"


class DailyLimitReached(Exception):
    """The student has asked today's limit (429); they can ask again after midnight."""

    def __init__(self, retry_after: int) -> None:
        super().__init__("daily question limit reached")
        # Seconds until midnight in Halifax, for the Retry-After header.
        self.retry_after = retry_after


def halifax_day(now: datetime) -> date:
    return now.astimezone(get_settings().tz).date()


def seconds_until_midnight(now: datetime) -> int:
    """Until the next midnight in Halifax, counted in UTC so a 23- or 25-hour day is right."""
    tz = get_settings().tz
    midnight = datetime.combine(halifax_day(now) + timedelta(days=1), time(0), tzinfo=tz)
    return int((midnight.astimezone(UTC) - now.astimezone(UTC)).total_seconds())


async def _usage(db: AsyncSession, user_id: int, day: date) -> AssistantDailyUsage | None:
    on_day = AssistantDailyUsage.usage_date == day
    query = select(AssistantDailyUsage).where(AssistantDailyUsage.user_id == user_id, on_day)
    return await db.scalar(query)


async def daily_question_limit(db: AsyncSession) -> int:
    """The admin's limit, or the configured default if none is saved or it isn't valid."""
    return await get_positive_int(db, DAILY_LIMIT_KEY, get_settings().assistant_daily_limit)


async def set_daily_question_limit(db: AsyncSession, limit: int, admin: User) -> None:
    await save_setting(db, DAILY_LIMIT_KEY, str(limit), admin)


async def check_daily_limit(db: AsyncSession, user_id: int, now: datetime) -> None:
    """Raises DailyLimitReached once today's questions reach the limit."""
    usage = await _usage(db, user_id, halifax_day(now))
    if usage is not None and usage.question_count >= await daily_question_limit(db):
        raise DailyLimitReached(seconds_until_midnight(now))


async def count_question(db: AsyncSession, user_id: int, now: datetime) -> None:
    """One more question today. The caller commits it together with the saved question."""
    day = halifax_day(now)
    usage = await _usage(db, user_id, day)
    if usage is None:
        db.add(AssistantDailyUsage(user_id=user_id, usage_date=day, question_count=1))
        return
    # Added in SQL, so two questions sent at once both count.
    usage.question_count = AssistantDailyUsage.question_count + 1


async def questions_asked_on(db: AsyncSession, day: date) -> int:
    """How many questions all students asked together on this Halifax day."""
    total = func.coalesce(func.sum(AssistantDailyUsage.question_count), 0)
    return await db.scalar(select(total).where(AssistantDailyUsage.usage_date == day))
