"""#55/#57: a Place's opening hours on one Halifax day, holiday closures applied. Pure, so the
day is always passed in (callers use today_in_halifax())."""

from datetime import date
from typing import Any

from app.schemas.places import DayHours

# Keys of Place.operating_hours, in date.weekday() order.
WEEKDAY_KEYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def day_hours(
    operating_hours: dict[str, Any] | None, holiday_closures: list[dict[str, Any]] | None, day: date
) -> DayHours:
    holiday = next(
        (
            closure["name"]
            for closure in holiday_closures or []
            if closure["date"] == day.isoformat()
        ),
        None,
    )
    # A holiday shuts an otherwise open day; a weekday the admin never filled in counts as closed.
    periods = [] if holiday else (operating_hours or {}).get(WEEKDAY_KEYS[day.weekday()], [])
    return DayHours(date=day, periods=periods, holiday=holiday)
