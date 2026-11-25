from datetime import date, timedelta

import pytest

from app.services.reminder_rules import REMINDER_DAYS, reminder_step

TODAY = date(2026, 9, 10)


def due_in(days: int) -> date:
    return TODAY + timedelta(days=days)


def test_reminders_go_out_7_3_and_1_day_before() -> None:
    assert REMINDER_DAYS == (7, 3, 1)


@pytest.mark.parametrize(
    ("days_left", "step"),
    [
        (8, None),  # too early
        (7, 7),
        (6, 7),  # a missed run catches up with the 7-day reminder, not three emails
        (4, 7),
        (3, 3),
        (2, 3),
        (1, 1),
        (0, None),  # due today: the checklist shows it in red, no more emails
        (-1, None),  # overdue
    ],
)
def test_step_for_days_left(days_left: int, step: int | None) -> None:
    assert reminder_step(due_in(days_left), "not_started", TODAY) == step


def test_no_reminder_without_a_deadline() -> None:
    assert reminder_step(None, "not_started", TODAY) is None


@pytest.mark.parametrize("status", ["not_started", "in_progress"])
def test_unfinished_tasks_get_reminders(status: str) -> None:
    assert reminder_step(due_in(3), status, TODAY) == 3


@pytest.mark.parametrize("status", ["done", "applied"])
def test_finished_tasks_get_none(status: str) -> None:
    # "applied" counts as finished, as it does for unlocking tasks (#20).
    assert reminder_step(due_in(3), status, TODAY) is None
