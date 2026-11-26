"""#187 (#62): what the Monday summary says, and who is too new to get one."""

from datetime import UTC, date, datetime, timedelta

import pytest

from app.schemas.checklist import ChecklistItem
from app.services.weekly_summary_rules import (
    Deadline,
    WeeklySummary,
    is_summary_day,
    joined_recently,
    summarise,
    week_of,
)

MONDAY = date(2026, 9, 14)


def item(
    title: str = "Task", status: str = "not_started", due: date | None = None
) -> ChecklistItem:
    return ChecklistItem(
        id=1,
        title=title,
        short_description="",
        category="finance",
        priority_group="do_soon",
        estimated_time_minutes=None,
        is_personal=False,
        is_application=True,
        due_date=due,
        status=status,
        locked=False,
        blocked_by=[],
        effective_group="do_soon",
        deadline_state="none",
    )


# --- tasks left and progress ---


def test_counts_tasks_left_and_progress_like_the_checklist() -> None:
    items = [item(status="done"), item(status="done"), item(), item(status="in_progress")]

    summary = summarise(items, MONDAY)

    assert summary is not None
    assert (summary.done, summary.total, summary.tasks_left) == (2, 4, 2)
    assert summary.percent == 50


@pytest.mark.parametrize(
    ("done", "total", "percent"),
    [(0, 3, 0), (1, 3, 33), (2, 3, 66), (14, 15, 93)],
)
def test_progress_rounds_down_so_it_never_says_100_with_tasks_left(
    done: int, total: int, percent: int
) -> None:
    assert WeeklySummary(done=done, total=total, deadlines=()).percent == percent


def test_an_applied_task_is_still_left_as_on_the_progress_bar() -> None:
    # The checklist's "X of Y done" counts done only (#168), so the email says the same.
    summary = summarise([item(status="applied"), item(status="done")], MONDAY)

    assert summary is not None
    assert summary.tasks_left == 1


def test_no_summary_when_everything_is_done() -> None:
    assert summarise([item(status="done"), item(status="done")], MONDAY) is None


def test_no_summary_for_an_empty_checklist() -> None:
    assert summarise([], MONDAY) is None


# --- next three deadlines ---


def test_next_three_deadlines_soonest_first() -> None:
    items = [
        item("Fourth", due=MONDAY + timedelta(days=20)),
        item("Second", due=MONDAY + timedelta(days=5)),
        item("No date"),
        item("First", due=MONDAY),
        item("Third", due=MONDAY + timedelta(days=9)),
    ]

    summary = summarise(items, MONDAY)

    assert summary is not None
    assert summary.deadlines == (
        Deadline("First", MONDAY),
        Deadline("Second", MONDAY + timedelta(days=5)),
        Deadline("Third", MONDAY + timedelta(days=9)),
    )


def test_deadlines_skip_finished_and_past_tasks() -> None:
    items = [
        item("Done", status="done", due=MONDAY + timedelta(days=1)),
        item("Applied", status="applied", due=MONDAY + timedelta(days=2)),
        item("Yesterday", due=MONDAY - timedelta(days=1)),
        item("Next", due=MONDAY + timedelta(days=3)),
    ]

    summary = summarise(items, MONDAY)

    assert summary is not None
    assert summary.deadlines == (Deadline("Next", MONDAY + timedelta(days=3)),)


def test_fewer_than_three_deadlines_or_none() -> None:
    summary = summarise([item(), item()], MONDAY)

    assert summary is not None
    assert summary.deadlines == ()


# --- joined under 2 days ago ---


NOW = datetime(2026, 9, 14, 11, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    ("joined_ago", "recent"),
    [
        (timedelta(hours=1), True),
        (timedelta(days=2) - timedelta(seconds=1), True),
        (timedelta(days=2), False),
        (timedelta(days=30), False),
    ],
)
def test_joined_under_2_days_ago(joined_ago: timedelta, recent: bool) -> None:
    # created_at is stored as naive UTC (CLAUDE.md §9).
    created_at = (NOW - joined_ago).replace(tzinfo=None)

    assert joined_recently(created_at, NOW) is recent


# --- Mondays ---


@pytest.mark.parametrize(
    ("day", "monday"),
    [
        (MONDAY, MONDAY),
        (MONDAY + timedelta(days=6), MONDAY),
        (MONDAY + timedelta(days=7), MONDAY + timedelta(days=7)),
    ],
)
def test_week_of_is_its_monday(day: date, monday: date) -> None:
    assert week_of(day) == monday


@pytest.mark.parametrize(("offset", "expected"), [(0, True), (1, False), (6, False), (7, True)])
def test_summaries_go_out_on_mondays(offset: int, expected: bool) -> None:
    assert is_summary_day(MONDAY + timedelta(days=offset)) is expected
