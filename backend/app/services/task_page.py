"""#18 task page: one visible library task with its page body, office and document ticks;
#55 its visit pack."""

from datetime import date, timedelta

from sqlalchemy import ColumnElement, delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import GuidedApplication, School, Task, User, UserDocumentTick
from app.schemas.checklist import DocumentTicksOut, PlaceOut, TaskDetail
from app.schemas.places import Directions, VisitPack
from app.services.checklist import (
    StatusNotAllowed,
    StudentChecklist,
    TaskNotFound,
    load_student_checklist,
)
from app.services.onboarding import today_in_halifax
from app.services.opening_hours import day_hours
from app.services.places import active_place, place_detail
from app.services.student_address import decrypt_address

# The onboarding choice for a school we don't list: there is no campus to start directions from.
NO_CAMPUS_SCHOOL = "Other"


class NoOfficeToVisit(LookupError):
    """#55: the task has no active Place, so there is no visit to prepare (also a 404)."""


def visible_task(checklist: StudentChecklist, task_id: int) -> Task:
    """#19: a task that doesn't apply to the student is a 404, same as one that doesn't exist."""
    task = next((t for t in checklist.tasks if t.id == task_id), None)
    if task is None:
        raise TaskNotFound
    return task


def _ticks_of(user: User, task: Task) -> ColumnElement[bool]:
    """The student's document ticks on this task."""
    return (UserDocumentTick.user_id == user.id) & (UserDocumentTick.task_id == task.id)


async def _ticked_documents(db: AsyncSession, user: User, task: Task) -> list[str]:
    """Ticked names still on the task's list, in the list's order."""
    ticked = set(
        await db.scalars(select(UserDocumentTick.document_name).where(_ticks_of(user, task)))
    )
    return [name for name in task.required_documents if name in ticked]


async def _place(db: AsyncSession, task: Task) -> PlaceOut | None:
    place = await active_place(db, task.place_id)
    if place is None:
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
    its_guide = (GuidedApplication.task_id == task.id) & GuidedApplication.is_active
    guide_id = await db.scalar(select(GuidedApplication.id).where(its_guide))
    return guide_id is not None


async def get_task_detail(
    db: AsyncSession, user: User, task_id: int, today: date | None = None
) -> TaskDetail:
    checklist = await load_student_checklist(db, user)
    task = visible_task(checklist, task_id)
    # Read everything first, then build: the response itself does no I/O.
    row = checklist.item(task, today or today_in_halifax())
    ticked = await _ticked_documents(db, user, task)
    has_guide = await _has_guide(db, task)
    place = await _place(db, task)
    verified = task.last_verified_at
    return TaskDetail(
        **row.model_dump(),
        full_description=task.full_description or task.short_description,
        required_documents=task.required_documents,
        ticked_documents=ticked,
        official_links=task.official_links,
        source_url=task.source_url,
        last_verified_at=verified.date() if verified else None,
        has_guide=has_guide,
        place=place,
    )


async def set_document_tick(
    db: AsyncSession, user: User, task_id: int, document: str, ticked: bool
) -> DocumentTicksOut:
    """#18/#55: ticks or unticks one document; ticking twice changes nothing."""
    task = visible_task(await load_student_checklist(db, user), task_id)
    if document not in task.required_documents:
        raise StatusNotAllowed("Not one of this task's documents")
    this_document = UserDocumentTick.document_name == document
    existing = await db.scalar(
        select(UserDocumentTick.id).where(_ticks_of(user, task), this_document)
    )
    if ticked and existing is None:
        db.add(UserDocumentTick(user_id=user.id, task_id=task.id, document_name=document))
    elif not ticked and existing is not None:
        await db.execute(delete(UserDocumentTick).where(UserDocumentTick.id == existing))
    await db.commit()
    return DocumentTicksOut(id=task.id, ticked_documents=await _ticked_documents(db, user, task))


async def _campus(db: AsyncSession, school_id: int | None) -> str | None:
    """Where directions start until #15 adds the student's address: the campus as a maps search
    ("Saint Mary's University, Halifax"). Schools have no street address of their own."""
    school = await db.get(School, school_id) if school_id is not None else None
    if school is None or school.short_name == NO_CAMPUS_SCHOOL:
        return None
    return ", ".join(part for part in (school.name, school.city) if part)


async def get_visit_pack(
    db: AsyncSession, user: User, task_id: int, today: date | None = None
) -> VisitPack:
    """#55: one page for an office visit; 404 (NoOfficeToVisit) when the task has no office."""
    checklist = await load_student_checklist(db, user)
    task = visible_task(checklist, task_id)
    place = await active_place(db, task.place_id)
    if place is None:
        raise NoOfficeToVisit
    today = today or today_in_halifax()
    # #15: from the student's own address when they saved one, else from their campus.
    address = decrypt_address(checklist.profile.address_encrypted)
    origin = address or await _campus(db, checklist.profile.school_id)
    return VisitPack(
        task_id=task.id,
        title=task.title,
        place=place_detail(place),
        required_documents=task.required_documents,
        ticked_documents=await _ticked_documents(db, user, task),
        today=day_hours(place.operating_hours, place.holiday_closures, today),
        tomorrow=day_hours(place.operating_hours, place.holiday_closures, today + timedelta(1)),
        official_url=task.source_url or place.website,
        directions=Directions(
            origin=origin,
            from_campus=address is None and origin is not None,
            destination=place.address,
        ),
    )
