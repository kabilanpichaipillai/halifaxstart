"""#110 (A9): admins create and edit guides as content. Every save is checked with the same rules
as the seed (guide_content.py), so the guide engine can trust what it reads, and students see the
change on their next page load (AC5). Saved progress that no longer fits the new steps starts
over (services/guides.py), so an admin can reorder or remove steps safely."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import GuidedApplication, Task
from app.schemas.admin_guides import (
    GuideAdminOut,
    GuideAdminRow,
    GuideCreate,
    GuideIn,
    GuideStepAdmin,
)
from app.schemas.checklist import TaskRef
from app.services.guide_content import check_guide, guide_steps

GUIDE_FIELDS = ("title", "back_label", "finished_message", "finished_title", "finished_body")


class AdminGuideNotFound(LookupError):
    """No guide with that id (404)."""


class GuideTaskNotFound(LookupError):
    """A new guide names a task that doesn't exist (404)."""


class TaskHasGuide(Exception):
    """The task already has a guide; each task has at most one (409)."""


# How a step is saved, as the guide page and the seed hold it: `goTo`, `variesBy`, `showsPlace`,
# and no empty fields.
_AS_SAVED: dict[str, Any] = {
    "mode": "json",
    "by_alias": True,
    "exclude_none": True,
    "exclude_defaults": True,
}
# A guide with its steps loaded.
_WITH_STEPS = select(GuidedApplication).options(selectinload(GuidedApplication.steps))


def _step_dicts(body: GuideIn) -> list[dict[str, Any]]:
    """The steps as they are saved."""
    return [
        step.model_dump(**_AS_SAVED) | {"id": step.id, "type": step.type} for step in body.steps
    ]


async def _task_slugs(db: AsyncSession) -> set[str]:
    return set(await db.scalars(select(Task.slug)))


async def _load(db: AsyncSession, guide_id: int) -> GuidedApplication:
    guide = await db.scalar(_WITH_STEPS.where(GuidedApplication.id == guide_id))
    if guide is None:
        raise AdminGuideNotFound
    return guide


async def _task_ref(db: AsyncSession, task_id: int) -> TaskRef:
    task = await db.get(Task, task_id)
    return TaskRef(id=task.id, title=task.title)


def _row(guide: GuidedApplication, task: TaskRef) -> dict[str, Any]:
    return {
        "id": guide.id,
        "slug": guide.slug,
        "task": task,
        "title": guide.title,
        "step_count": len(guide.steps),
        "is_active": guide.is_active,
        "version": guide.version,
        "updated_at": guide.updated_at,
    }


async def _out(db: AsyncSession, guide: GuidedApplication) -> GuideAdminOut:
    await db.refresh(guide, ["updated_at"])
    return GuideAdminOut(
        **_row(guide, await _task_ref(db, guide.task_id)),
        back_label=guide.back_label,
        finished_message=guide.finished_message,
        finished_title=guide.finished_title,
        finished_body=guide.finished_body,
        steps=[
            GuideStepAdmin.model_validate(
                {"id": step.step_key, "type": step.step_type, **step.content_payload}
            )
            for step in guide.steps
        ],
    )


async def _apply(db: AsyncSession, guide: GuidedApplication, body: GuideIn) -> None:
    """Checks the content, then writes it; nothing changes when the check fails."""
    steps = _step_dicts(body)
    check_guide(guide.slug, steps, await _task_slugs(db))
    for field in GUIDE_FIELDS:
        setattr(guide, field, getattr(body, field))
    guide.steps = guide_steps(guide, steps)


async def list_guides(db: AsyncSession) -> list[GuideAdminRow]:
    guides = await db.scalars(_WITH_STEPS.order_by(GuidedApplication.title))
    titles = dict((await db.execute(select(Task.id, Task.title))).all())
    return [
        GuideAdminRow(**_row(guide, TaskRef(id=guide.task_id, title=titles[guide.task_id])))
        for guide in guides
    ]


async def get_guide(db: AsyncSession, guide_id: int) -> GuideAdminOut:
    return await _out(db, await _load(db, guide_id))


async def create_guide(db: AsyncSession, body: GuideCreate) -> GuideAdminOut:
    task = await db.get(Task, body.task_id)
    if task is None:
        raise GuideTaskNotFound
    if await db.scalar(select(GuidedApplication.id).where(GuidedApplication.task_id == task.id)):
        raise TaskHasGuide
    # One guide per task, so the task's slug is a unique natural key for it.
    guide = GuidedApplication(slug=task.slug, task_id=task.id, steps=[])
    await _apply(db, guide, body)
    db.add(guide)
    await db.commit()
    return await _out(db, await _load(db, guide.id))


async def update_guide(db: AsyncSession, guide_id: int, body: GuideIn) -> GuideAdminOut:
    guide = await _load(db, guide_id)
    await _apply(db, guide, body)
    guide.version += 1
    await db.commit()
    return await _out(db, await _load(db, guide_id))


async def set_active(db: AsyncSession, guide_id: int, is_active: bool) -> GuideAdminOut:
    """A turned-off guide disappears for students at once ("Start guided application" goes)."""
    guide = await _load(db, guide_id)
    guide.is_active = is_active
    await db.commit()
    return await _out(db, await _load(db, guide_id))
