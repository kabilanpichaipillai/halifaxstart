"""Deadline reminders (#60) and Monday summaries (#187): `python -m app.jobs.reminders`."""

# Without --daily it sends today's emails once (for cron or a demo). With --daily it keeps running
# and sends them every day at REMINDER_HOUR, Halifax time; the compose `scheduler` service runs
# this. The weekly summary goes out on Mondays only. Running twice is harmless: the logs stop
# repeats.

import argparse
import asyncio
import logging
from datetime import UTC, datetime, time, timedelta

from app.core.config import get_settings
from app.core.db import SessionLocal, engine
from app.services.email import get_email_sender
from app.services.reminders import send_due_reminders
from app.services.weekly_summary import send_weekly_summaries

logger = logging.getLogger(__name__)


def next_run(now: datetime, hour: int) -> datetime:
    """The next `hour`:00 after `now`, in `now`'s time zone."""
    today_at = datetime.combine(now.date(), time(hour), tzinfo=now.tzinfo)
    if now < today_at:
        return today_at
    return datetime.combine(now.date() + timedelta(days=1), time(hour), tzinfo=now.tzinfo)


def seconds_until(target: datetime, now: datetime) -> float:
    # Compare in UTC: subtracting two times in the same zone ignores a daylight-saving change.
    return max(0.0, (target.astimezone(UTC) - now.astimezone(UTC)).total_seconds())


async def run_once() -> tuple[int, int]:
    """(deadline reminders, weekly summaries) sent."""
    sender = get_email_sender()
    async with SessionLocal() as db:
        reminders = await send_due_reminders(db, sender)
        summaries = await send_weekly_summaries(db, sender)
    return reminders, summaries


async def run_daily() -> None:
    settings = get_settings()
    while True:
        now = datetime.now(settings.tz)
        run_at = next_run(now, settings.reminder_hour)
        logger.info("Next reminder run at %s", run_at.isoformat())
        await asyncio.sleep(seconds_until(run_at, now))
        try:
            await run_once()
        except Exception:
            # Keep the scheduler alive (e.g. the database restarting); try again tomorrow.
            logger.exception("Reminder run failed")


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--daily", action="store_true", help="run every day at REMINDER_HOUR")
    if parser.parse_args().daily:
        await run_daily()
    reminders, summaries = await run_once()
    await engine.dispose()
    print(f"deadline reminders sent: {reminders}, weekly summaries sent: {summaries}")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
