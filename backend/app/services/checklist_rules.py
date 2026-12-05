"""Pure checklist rules: which tasks a student sees, when they are due, what blocks them.

No database access here, so the rules are tested on their own and reused by the checklist service
and (later) by reminders and the task page.
"""

from collections.abc import Mapping
from datetime import date, timedelta

from app.models import Task
from app.schemas.checklist import DeadlineState, PriorityGroup

# #20: both count as finished, so they unlock the tasks that depend on them.
FINISHED_STATUSES = frozenset({"applied", "done"})

# #22: due within 3 days shows orange; #168: due within 7 days (or overdue) moves up to Do now.
# The client uses the same numbers (frontend/src/checklist/rules.js) to regroup without a reload.
WARNING_WITHIN_DAYS = 3
DO_NOW_WITHIN_DAYS = 7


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


def deadline_state(due: date | None, status: str, today: date) -> DeadlineState:
    """#22: the colour of the due date. A finished task is never late."""
    if due is None:
        return "none"
    if is_finished(status):
        return "ok"
    days = (due - today).days
    if days < 0:
        return "overdue"
    return "warning" if days <= WARNING_WITHIN_DAYS else "ok"


def effective_group(
    priority_group: PriorityGroup, due: date | None, status: str, today: date
) -> PriorityGroup:
    """#168: the group a task shows in: its usual one, unless unfinished and due within 7 days."""
    urgent = (
        due is not None and not is_finished(status) and (due - today).days <= DO_NOW_WITHIN_DAYS
    )
    return "do_now" if urgent else priority_group


def blocked_by(task: Task, visible_ids: set[int], statuses: Mapping[int, str]) -> list[Task]:
    """#20: the prerequisites the student can see that aren't Done or Applied yet.

    A prerequisite outside `visible_ids` (another school's, or international-only for a domestic
    student) never blocks: the student could never finish it.
    """

    def still_open(prerequisite: Task) -> bool:
        return not is_finished(statuses.get(prerequisite.id, "not_started"))

    return [p for p in task.prerequisites if p.id in visible_ids and still_open(p)]
