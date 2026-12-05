"""#23 guided applications: a task's guide with the student's progress, saving that progress and
finishing the guide (#24: SIN becomes Applied, which unlocks Bank account).

The branching rules live in guide_flow; this module loads the rows, checks the student may see
the task (same 404 as the task page) and raises domain errors that the handler maps to HTTP."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import GuidedApplication, StudentGuideProgress, User
from app.schemas.checklist import StatusResult, TaskRef
from app.schemas.guides import GuideOut, GuideProgress, GuideStepOut
from app.services.checklist import (
    StudentChecklist,
    load_student_checklist,
    update_task_status,
)
from app.services.guide_flow import (
    Step,
    can_finish,
    can_reach,
    fits,
    status_after,
    valid_answers,
)
from app.services.task_page import visible_task


class GuideNotFound(LookupError):
    """The task has no active guide (404)."""


class InvalidAnswers(ValueError):
    """An answer the guide doesn't offer, e.g. typed text (422)."""


class StepNotOpen(Exception):
    """The answers so far don't lead there, or the guide can't finish yet (409)."""


class _StudentGuide:
    """One student's view of one guide, loaded once per request."""

    def __init__(
        self,
        checklist: StudentChecklist,
        guide: GuidedApplication,
        progress: StudentGuideProgress | None,
    ) -> None:
        self.checklist = checklist
        self.guide = guide
        self.row = progress
        self.steps: list[Step] = [
            {"id": s.step_key, "type": s.step_type, **s.content_payload} for s in guide.steps
        ]

    def progress(self) -> GuideProgress:
        """The saved progress, or a fresh start when there is none or the content has changed so
        that it no longer fits (e.g. the saved step was removed)."""
        row = self.row
        if row is None or not fits(self.steps, row.current_step, row.responses):
            return GuideProgress(step=self.steps[0]["id"], answers={}, status="not_started")
        return GuideProgress(step=row.current_step, answers=row.responses, status=row.status)

    def step_out(self, step: Step) -> GuideStepOut:
        if step.get("options"):
            step = {**step, "options": [self._option_out(o) for o in step["options"]]}
        return GuideStepOut.model_validate(step)

    def _option_out(self, option: dict[str, Any]) -> dict[str, Any]:
        pause = option.get("pause")
        if not pause:
            return option
        return {**option, "pause": {**pause, "task": self._linked_task(pause.get("task"))}}

    def _linked_task(self, slug: str | None) -> TaskRef | None:
        """The pause's task by slug, only when it is on the student's checklist (#19)."""
        task = next((t for t in self.checklist.tasks if t.slug == slug), None)
        return TaskRef(id=task.id, title=task.title) if task else None


async def _active_guide(db: AsyncSession, task_id: int) -> GuidedApplication:
    """The task's active guide with its steps; GuideNotFound when there is none (or it's empty)."""
    its_guide = (GuidedApplication.task_id == task_id) & GuidedApplication.is_active
    with_steps = select(GuidedApplication).options(selectinload(GuidedApplication.steps))
    guide = await db.scalar(with_steps.where(its_guide))
    if guide is None or not guide.steps:
        raise GuideNotFound
    return guide


async def _saved_progress(
    db: AsyncSession, user: User, guide: GuidedApplication
) -> StudentGuideProgress | None:
    theirs = (StudentGuideProgress.user_id == user.id) & (StudentGuideProgress.guide_id == guide.id)
    return await db.scalar(select(StudentGuideProgress).where(theirs))


async def _load(db: AsyncSession, user: User, task_id: int) -> _StudentGuide:
    checklist = await load_student_checklist(db, user)
    guide = await _active_guide(db, visible_task(checklist, task_id).id)
    return _StudentGuide(checklist, guide, await _saved_progress(db, user, guide))


async def get_guide(db: AsyncSession, user: User, task_id: int) -> GuideOut:
    """The task's guide and where the student is in it; an unstarted guide opens on step 1."""
    loaded = await _load(db, user, task_id)
    guide = loaded.guide
    return GuideOut(
        task_id=task_id,
        title=guide.title,
        back_label=guide.back_label,
        finished_message=guide.finished_message,
        finished_title=guide.finished_title,
        finished_body=guide.finished_body,
        steps=[loaded.step_out(step) for step in loaded.steps],
        progress=loaded.progress(),
    )


async def save_progress(
    db: AsyncSession, user: User, task_id: int, step: str, answers: dict[str, str]
) -> GuideProgress:
    """Saves the student's step and answers ("Save and finish later" and every Next)."""
    loaded = await _load(db, user, task_id)
    if not valid_answers(loaded.steps, answers):
        raise InvalidAnswers("Invalid answer")
    if not can_reach(loaded.steps, step, answers):
        raise StepNotOpen("That step isn't open yet")
    row = loaded.row
    if row is None:
        row = StudentGuideProgress(user_id=user.id, guide_id=loaded.guide.id)
        db.add(row)
    row.current_step = step
    row.responses = answers
    row.status = status_after(loaded.steps, step, answers)
    await db.commit()
    return GuideProgress(step=step, answers=answers, status=row.status)


async def finish_guide(db: AsyncSession, user: User, task_id: int) -> StatusResult:
    """#24: marks the task Applied, or Done when it isn't an application (#23: "Applied, or Done,
    per guide"; only applications can be Applied, #22), and reports what that unlocked. 409
    unless the student is on the last screen and the saved answers finish the guide (a study
    permit and a method): the client wants the status to change only at the end, never on
    opening or half-way through."""
    loaded = await _load(db, user, task_id)
    row = loaded.row
    on_last_step = row is not None and row.current_step == loaded.steps[-1]["id"]
    if not on_last_step or not can_finish(loaded.steps, row.responses):
        raise StepNotOpen("Finish the earlier steps first")
    row.status = "completed"
    # The normal status update commits the progress with it, and unlocks Bank account (#20).
    task = visible_task(loaded.checklist, task_id)
    status = "applied" if task.is_application else "done"
    return await update_task_status(db, user, task_id, status)
