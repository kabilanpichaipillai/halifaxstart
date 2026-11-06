"""#18 task page: one visible library task with its page body, office and document ticks."""

from datetime import date

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import GuidedApplication, Place, Task, User, UserDocumentTick
from app.schemas.checklist import DocumentTicksOut, PlaceOut, TaskDetail
from app.services.checklist import (
    StatusNotAllowed,
    StudentChecklist,
    TaskNotFound,
    load_student_checklist,
)
from app.services.onboarding import today_in_halifax


def visible_task(checklist: StudentChecklist, task_id: int) -> Task:
    """#19: a task that doesn't apply to the student is a 404, same as one that doesn't exist."""
    task = next((t for t in checklist.tasks if t.id == task_id), None)
    if task is None:
        raise TaskNotFound
    return task


async def _ticked_documents(db: AsyncSession, user: User, task: Task) -> list[str]:
    """Ticked names still on the task's list, in the list's order."""
    ticked = set(
        await db.scalars(
            select(UserDocumentTick.document_name).where(
                UserDocumentTick.user_id == user.id, UserDocumentTick.task_id == task.id
            )
        )
    )
    return [name for name in task.required_documents if name in ticked]


async def _place(db: AsyncSession, task: Task) -> PlaceOut | None:
    place = await db.get(Place, task.place_id) if task.place_id else None
    if place is None or not place.is_active:
        return None
    return PlaceOut(
        name=place.name,
        address=place.address,
        phone=place.phone,
        operating_hours=place.operating_hours or {},
        holiday_closures=place.holiday_closures or [],
    )


async def _has_guide(db: AsyncSession, task: Task) -> bool:
    """#23: whether "Start guided application" shows (an active guide exists for the task)."""
    guide_id = await db.scalar(
        select(GuidedApplication.id).where(
            GuidedApplication.task_id == task.id, GuidedApplication.is_active
        )
    )
    return guide_id is not None


async def get_task_detail(
    db: AsyncSession, user: User, task_id: int, today: date | None = None
) -> TaskDetail:
    checklist = await load_student_checklist(db, user)
    task = visible_task(checklist, task_id)
    return TaskDetail(
        **checklist.item(task, today or today_in_halifax()).model_dump(),
        full_description=task.full_description or task.short_description,
        required_documents=task.required_documents,
        ticked_documents=await _ticked_documents(db, user, task),
        official_links=task.official_links,
        source_url=task.source_url,
        last_verified_at=task.last_verified_at.date() if task.last_verified_at else None,
        has_guide=await _has_guide(db, task),
        place=await _place(db, task),
    )


async def set_document_tick(
    db: AsyncSession, user: User, task_id: int, document: str, ticked: bool
) -> DocumentTicksOut:
    """#18/#55: ticks or unticks one document; ticking twice changes nothing."""
    task = visible_task(await load_student_checklist(db, user), task_id)
    if document not in task.required_documents:
        raise StatusNotAllowed("Not one of this task's documents")
    existing = await db.scalar(
        select(UserDocumentTick.id).where(
            UserDocumentTick.user_id == user.id,
            UserDocumentTick.task_id == task.id,
            UserDocumentTick.document_name == document,
        )
    )
    if ticked and existing is None:
        db.add(UserDocumentTick(user_id=user.id, task_id=task.id, document_name=document))
    elif not ticked and existing is not None:
        await db.execute(delete(UserDocumentTick).where(UserDocumentTick.id == existing))
    await db.commit()
    return DocumentTicksOut(id=task.id, ticked_documents=await _ticked_documents(db, user, task))
