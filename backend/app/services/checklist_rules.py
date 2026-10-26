"""Pure checklist rules: which tasks a student sees, when they are due, what blocks them.

No database access here, so the rules are tested on their own and reused by the checklist service
and (later) by reminders and the task page.
"""

from collections.abc import Mapping
from datetime import date, timedelta

from app.models import Task

# #20: both count as finished, so they unlock the tasks that depend on them.
FINISHED_STATUSES = frozenset({"applied", "done"})


def is_visible(task: Task, school_id: int | None, is_international: bool) -> bool:
    """#19: active, for the student's school (no schools listed = every school), and
    international-only tasks only for international students."""
    if not task.is_active:
        return False
    if task.is_international_only and not is_international:
        return False
    return not task.schools or any(school.id == school_id for school in task.schools)


def due_date(task: Task, arrival: date) -> date | None:
    """#22: arrival date + the task's days, a fixed date, or no deadline."""
    if task.deadline_type == "arrival_relative" and task.deadline_days_offset is not None:
        return arrival + timedelta(days=task.deadline_days_offset)
    if task.deadline_type == "fixed_date":
        return task.fixed_deadline_date
    return None


def is_finished(status: str) -> bool:
    return status in FINISHED_STATUSES


def blocked_by(task: Task, visible_ids: set[int], statuses: Mapping[int, str]) -> list[Task]:
    """#20: the prerequisites the student can see that aren't Done or Applied yet.

    A prerequisite outside `visible_ids` (another school's, or international-only for a domestic
    student) never blocks: the student could never finish it.
    """
    return [
        prerequisite
        for prerequisite in task.prerequisites
        if prerequisite.id in visible_ids
        and not is_finished(statuses.get(prerequisite.id, "not_started"))
    ]
