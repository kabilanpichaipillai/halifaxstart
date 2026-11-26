"""#47 (task #189): who the "no verified information" answer sends the student to."""

from dataclasses import dataclass, field

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, School, Task, User
from app.schemas.assistant import SourceRef
from app.services.checklist import (
    OnboardingIncomplete,
    StudentChecklist,
    load_student_checklist,
)

INTERNATIONAL, DOMESTIC, UNKNOWN = "international", "domestic", "unknown"

NOT_VERIFIED = "I don't have verified information on that."
# Every answerer gives this when nothing verified answers the question; ask() then replaces it
# with the student's own version (fallback_for) and logs the question.
FALLBACK_ANSWER = f"{NOT_VERIFIED} Your school's international student office can help."

# The seeded "Check in with your international student office" task. Its place (A1/A2) is the
# office the fallback names, so admins set the contact without a deploy.
OFFICE_TASK_SLUG = "international-office"
# The onboarding choice for a school we don't list: there is no office to name.
OTHER_SCHOOL = "Other"


@dataclass(frozen=True)
class Fallback:
    text: str
    sources: list[SourceRef] = field(default_factory=list)
    student_type: str = UNKNOWN


async def fallback_for(db: AsyncSession, user: User) -> Fallback:
    """The fallback for this student: their office, by school and international or not."""
    checklist = await _checklist(db, user)
    if checklist is None:
        return Fallback(FALLBACK_ANSWER)
    school = await _named_school(db, checklist.profile.school_id)
    if not checklist.profile.is_international:
        return Fallback(_student_services(school), student_type=DOMESTIC)
    task = next((task for task in checklist.tasks if task.slug == OFFICE_TASK_SLUG), None)
    place = await _office_place(db, task)
    sources = [_source("task", task.id, task.title)] if task else []
    if place is not None:
        sources.append(_source("place", place.id, place.name))
    return Fallback(_international_office(school, place), sources, INTERNATIONAL)


async def _checklist(db: AsyncSession, user: User) -> StudentChecklist | None:
    """None before onboarding is finished: there is no school or student type yet."""
    try:
        checklist = await load_student_checklist(db, user)
    except OnboardingIncomplete:
        checklist = None
    return checklist


async def _named_school(db: AsyncSession, school_id: int | None) -> School | None:
    school = await db.get(School, school_id) if school_id is not None else None
    return school if school is not None and school.short_name != OTHER_SCHOOL else None


async def _office_place(db: AsyncSession, task: Task | None) -> Place | None:
    if task is None or task.place_id is None:
        return None
    place = await db.get(Place, task.place_id)
    return place if place is not None and place.is_active else None


def _source(kind: str, source_id: int, label: str) -> SourceRef:
    return SourceRef(type=kind, id=source_id, label=label)


def _international_office(school: School | None, place: Place | None) -> str:
    if place is not None:
        contact = f"{place.name}, {place.phone}" if place.phone else place.name
        return f"{NOT_VERIFIED} Your international student office can help: {contact}."
    if school is not None:
        return f"{NOT_VERIFIED} Your international student office at {school.name} can help."
    return FALLBACK_ANSWER


def _student_services(school: School | None) -> str:
    where = f"Student services at {school.name}" if school else "Your school's student services"
    return f"{NOT_VERIFIED} {where} can help."
