"""#60: the scheduler sends reminders once a day at REMINDER_HOUR, Halifax time."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.core.config import Settings
from app.jobs.reminders import next_run, seconds_until

HALIFAX = ZoneInfo("America/Halifax")


def halifax(*args: int) -> datetime:
    return datetime(*args, tzinfo=HALIFAX)


def test_reminders_go_out_at_8_by_default() -> None:
    assert Settings().reminder_hour == 8


@pytest.mark.parametrize(
    ("now", "expected"),
    [
        (halifax(2026, 9, 10, 7, 59), halifax(2026, 9, 10, 8, 0)),  # later today
        (halifax(2026, 9, 10, 8, 0), halifax(2026, 9, 11, 8, 0)),  # just ran: tomorrow
        (halifax(2026, 9, 10, 23, 0), halifax(2026, 9, 11, 8, 0)),
        (halifax(2026, 12, 31, 9, 0), halifax(2027, 1, 1, 8, 0)),  # new year
    ],
)
def test_next_run(now: datetime, expected: datetime) -> None:
    assert next_run(now, hour=8) == expected


def test_next_run_is_8_in_the_morning_after_the_clocks_go_back() -> None:
    # Halifax leaves daylight time on 1 Nov 2026, so 08:00 to 08:00 is 25 real hours that day.
    now = halifax(2026, 10, 31, 8, 0)
    run_at = next_run(now, hour=8)

    assert run_at == halifax(2026, 11, 1, 8, 0)
    assert seconds_until(run_at, now) == timedelta(hours=25).total_seconds()


def test_seconds_until_a_time_in_the_past_is_zero() -> None:
    assert seconds_until(halifax(2026, 9, 10, 8, 0), halifax(2026, 9, 10, 9, 0)) == 0
