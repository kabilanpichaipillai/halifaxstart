"""#17 checklist: the student's visible library tasks with computed dates, locks and statuses,
plus their private personal tasks (#21). The rules themselves live in checklist_rules."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import StudentProfile, StudentTaskState, Task, User
from app.schemas.checklist import (
    ChecklistItem,
    ChecklistOut,
    PersonalTaskCreate,
    PersonalTaskOut,
    PersonalTaskUpdate,
    StatusResult,
    TaskRef,
    TaskStatus,
)
from app.services.checklist_rules import blocked_by, due_date, is_visible

# #21: personal tasks always arrive in Do soon; the client regroups them by date.
PERSONAL_GROUP = "do_soon"
PERSONAL_CATEGORY = "personal"


class OnboardingIncomplete(Exception):
    """No school or arrival date yet, so there is nothing to build the list from (409)."""


class TaskNotFound(Exception):
    """Doesn't exist, doesn't apply to the student, or is someone else's (404, same answer)."""


class StatusNotAllowed(ValueError):
    """e.g. "Applied" on a task that isn't an application (422)."""


class StudentChecklist:
    """Everything needed to answer for one student, loaded once per request."""

    def __init__(
        self, profile: StudentProfile, tasks: list[Task], states: list[StudentTaskState]
    ) -> None:
        self.profile = profile
        self.tasks = [
            task
            for task in tasks
            if is_visible(task, profile.school_id, bool(profile.is_international))
        ]
        self.visible_ids = {task.id for task in self.tasks}
        self.library_states = {s.task_id: s for s in states if not s.is_personal}
        self.personal = [s for s in states if s.is_personal]

    def statuses(self) -> dict[int, str]:
        return {task_id: state.status for task_id, state in self.library_states.items()}

    def locked_ids(self) -> set[int]:
        statuses = self.statuses()
        return {task.id for task in self.tasks if blocked_by(task, self.visible_ids, statuses)}

    def item(self, task: Task) -> ChecklistItem:
        statuses = self.statuses()
        blockers = blocked_by(task, self.visible_ids, statuses)
        return ChecklistItem(
            id=task.id,
            title=task.title,
            short_description=task.short_description,
            category=task.category,
            priority_group=task.priority_group,
            estimated_time_minutes=task.estimated_time_minutes,
            is_personal=False,
            is_application=task.is_application,
            due_date=due_date(task, self.profile.arrival_date),
            status=statuses.get(task.id, "not_started"),
            locked=bool(blockers),
            blocked_by=[TaskRef(id=b.id, title=b.title) for b in blockers],
        )


def _personal_item(state: StudentTaskState) -> ChecklistItem:
    return ChecklistItem(
        id=state.id,
        title=state.custom_title or "",
        short_description="",
        category=PERSONAL_CATEGORY,
        priority_group=PERSONAL_GROUP,
        estimated_time_minutes=None,
        is_personal=True,
        is_application=False,
        due_date=state.due_date,
        status=state.status,
        locked=False,
        blocked_by=[],
    )


def _set_status(state: StudentTaskState, status: TaskStatus) -> None:
    state.status = status
    if status != "done":
        state.completed_at = None
    elif state.completed_at is None:
        # Stored as naive UTC (CLAUDE.md §9).
        state.completed_at = datetime.now(UTC).replace(tzinfo=None)


async def load_student_checklist(db: AsyncSession, user: User) -> StudentChecklist:
    """The student's profile, visible tasks and states; OnboardingIncomplete before onboarding."""
    profile = await db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
    if profile is None or profile.onboarding_completed_at is None:
        raise OnboardingIncomplete
    tasks = await db.scalars(
        select(Task)
        .options(selectinload(Task.schools), selectinload(Task.prerequisites))
        .order_by(Task.id)
    )
    states = await db.scalars(
        select(StudentTaskState)
        .where(StudentTaskState.user_id == user.id)
        .order_by(StudentTaskState.id)
    )
    return StudentChecklist(profile, list(tasks), list(states))


async def get_checklist(db: AsyncSession, user: User) -> ChecklistOut:
    """#17: library tasks first (seed order), then personal tasks (oldest first)."""
    checklist = await load_student_checklist(db, user)
    items = [checklist.item(task) for task in checklist.tasks]
    items += [_personal_item(state) for state in checklist.personal]
    return ChecklistOut(display_name=user.display_name, tasks=items)


async def update_task_status(
    db: AsyncSession, user: User, task_id: int, status: TaskStatus
) -> StatusResult:
    """#20/#21: sets a library task's status (allowed even while locked) and reports the tasks
    this change unlocked."""
    checklist = await load_student_checklist(db, user)
    task = next((t for t in checklist.tasks if t.id == task_id), None)
    if task is None:
        raise TaskNotFound
    if status == "applied" and not task.is_application:
        raise StatusNotAllowed("Only application tasks can be marked Applied")

    locked_before = checklist.locked_ids()
    state = checklist.library_states.get(task_id)
    if state is None:
        state = StudentTaskState(user_id=user.id, task_id=task_id)
        db.add(state)
        checklist.library_states[task_id] = state
    _set_status(state, status)
    await db.commit()

    now_unlocked = locked_before - checklist.locked_ids()
    unlocked = [TaskRef(id=t.id, title=t.title) for t in checklist.tasks if t.id in now_unlocked]
    return StatusResult(id=task_id, status=status, unlocked=unlocked)


async def add_personal_task(
    db: AsyncSession, user: User, data: PersonalTaskCreate
) -> ChecklistItem:
    state = StudentTaskState(
        user_id=user.id,
        is_personal=True,
        custom_title=data.title,
        due_date=data.due_date,
        notes=data.notes,
        status="not_started",
    )
    db.add(state)
    await db.commit()
    return _personal_item(state)


async def _own_personal_task(db: AsyncSession, user: User, task_id: int) -> StudentTaskState:
    state = await db.scalar(
        select(StudentTaskState).where(
            StudentTaskState.id == task_id,
            StudentTaskState.user_id == user.id,
            StudentTaskState.is_personal.is_(True),
        )
    )
    if state is None:
        raise TaskNotFound
    return state


def _personal_out(state: StudentTaskState) -> PersonalTaskOut:
    return PersonalTaskOut(
        id=state.id,
        title=state.custom_title or "",
        due_date=state.due_date,
        notes=state.notes,
        status=state.status,
    )


async def get_personal_task(db: AsyncSession, user: User, task_id: int) -> PersonalTaskOut:
    return _personal_out(await _own_personal_task(db, user, task_id))


async def update_personal_task(
    db: AsyncSession, user: User, task_id: int, data: PersonalTaskUpdate
) -> PersonalTaskOut:
    """#21: replaces title, due date and notes; the status stays as it is."""
    state = await _own_personal_task(db, user, task_id)
    state.custom_title = data.title
    state.due_date = data.due_date
    state.notes = data.notes
    await db.commit()
    return _personal_out(state)


async def delete_personal_task(db: AsyncSession, user: User, task_id: int) -> None:
    """#21: removed for good (personal tasks have no history to keep)."""
    await db.delete(await _own_personal_task(db, user, task_id))
    await db.commit()


async def update_personal_task_status(
    db: AsyncSession, user: User, task_id: int, status: TaskStatus
) -> StatusResult:
    state = await _own_personal_task(db, user, task_id)
    if status == "applied":
        raise StatusNotAllowed("Personal tasks can't be marked Applied")
    _set_status(state, status)
    await db.commit()
    # Nothing depends on a personal task.
    return StatusResult(id=state.id, status=status, unlocked=[])
