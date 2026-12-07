"""Pure rules for the Monday summary email (#187): what it says, and who is too new for one."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from app.schemas.checklist import ChecklistItem
from app.services.checklist_rules import is_finished

NEXT_DEADLINES = 3
PERCENT = 100
# Someone who joined on Saturday has seen their checklist already; no summary until next week.
NEW_STUDENT = timedelta(days=2)


@dataclass(frozen=True)
class Deadline:
    title: str
    due: date


@dataclass(frozen=True)
class WeeklySummary:
    """Counts like the checklist's "X of Y done" (#168): done only, personal tasks included."""

    done: int
    total: int
    deadlines: tuple[Deadline, ...]

    @property
    def tasks_left(self) -> int:
        return self.total - self.done

    @property
    def percent(self) -> int:
        # Rounded down, so it never says 100% while a task is left.
        return self.done * PERCENT // self.total


def summarise(items: list[ChecklistItem], today: date) -> WeeklySummary | None:
    """None when there is nothing left to do (or nothing on the list)."""
    done = sum(item.status == "done" for item in items)
    if done == len(items):
        return None
    return WeeklySummary(done=done, total=len(items), deadlines=_next_deadlines(items, today))


def _is_upcoming(item: ChecklistItem, today: date) -> bool:
    # Due today or later and not finished; overdue ones already show in red on the checklist.
    due = item.due_date
    return due is not None and due >= today and not is_finished(item.status)


def _next_deadlines(items: list[ChecklistItem], today: date) -> tuple[Deadline, ...]:
    upcoming = [Deadline(item.title, item.due_date) for item in items if _is_upcoming(item, today)]
    return tuple(sorted(upcoming, key=lambda deadline: deadline.due)[:NEXT_DEADLINES])


def joined_recently(created_at: datetime, now: datetime) -> bool:
    """`created_at` is naive UTC as stored (CLAUDE.md §9); `now` is time-zone aware."""
    return now.astimezone(UTC).replace(tzinfo=None) - created_at < NEW_STUDENT


def week_of(day: date) -> date:
    """The Monday of `day`'s week."""
    return day - timedelta(days=day.weekday())


def is_summary_day(day: date) -> bool:
    return day.weekday() == 0
