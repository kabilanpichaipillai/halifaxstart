"""Pure rule for deadline reminder emails (#60): which reminder, if any, a task is due for today."""

from datetime import date

from app.services.checklist_rules import is_finished

# Days before the due date. Sorted largest first; each one is sent at most once per due date.
REMINDER_DAYS = (7, 3, 1)


def reminder_step(due: date | None, status: str, today: date) -> int | None:
    """The reminder (7, 3 or 1) for a task due on `due`, or None.

    It is the smallest step that is still at least the days left, so a job that missed a day
    sends one catch-up email instead of several. Nothing once the task is finished (done or
    applied), on or after the due date, or more than 7 days ahead.
    """
    if due is None or is_finished(status):
        return None
    days_left = (due - today).days
    if days_left < 1:
        return None
    return min((step for step in REMINDER_DAYS if days_left <= step), default=None)
