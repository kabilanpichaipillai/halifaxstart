"""#55/#57: which periods an office is open on one Halifax day, holidays applied."""

from datetime import date

import pytest

from app.services.opening_hours import day_hours
from tests.helpers import SERVICE_CANADA, WEEKDAY

HOURS = SERVICE_CANADA["operating_hours"]
CLOSURES = SERVICE_CANADA["holiday_closures"]


def periods(day: date, hours: dict = HOURS) -> list[dict[str, str]]:
    return day_hours(hours, CLOSURES, day).model_dump(mode="json")["periods"]


def test_a_weekday_has_that_days_periods() -> None:
    hours = day_hours(HOURS, CLOSURES, date(2026, 12, 24))  # Thursday

    assert hours.model_dump(mode="json") == {
        "date": "2026-12-24",
        "periods": WEEKDAY,
        "holiday": None,
    }


@pytest.mark.parametrize("day", [date(2026, 12, 26), date(2026, 12, 27)])  # Saturday, Sunday
def test_an_empty_list_means_closed_without_a_holiday(day: date) -> None:
    hours = day_hours(HOURS, CLOSURES, day)

    assert (hours.periods, hours.holiday) == ([], None)


def test_a_holiday_closes_an_otherwise_open_day_and_names_it() -> None:
    hours = day_hours(HOURS, CLOSURES, date(2026, 12, 25))  # Friday

    assert (hours.periods, hours.holiday) == ([], "Christmas Day")


def test_the_day_before_and_after_a_holiday_are_not_holidays() -> None:
    assert periods(date(2026, 12, 24)) == WEEKDAY
    assert day_hours(HOURS, CLOSURES, date(2026, 12, 26)).holiday is None


def test_split_days_keep_every_period_in_order() -> None:
    split = [{"opens": "09:00", "closes": "12:00"}, {"opens": "13:00", "closes": "16:30"}]

    assert periods(date(2026, 12, 24), {"thu": split}) == split


@pytest.mark.parametrize("hours", [None, {}, {"mon": WEEKDAY}])
def test_missing_hours_count_as_closed(hours: dict | None) -> None:
    assert day_hours(hours, None, date(2026, 12, 24)).periods == []
