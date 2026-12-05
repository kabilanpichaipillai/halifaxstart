"""#57/#170 fixed answers to the Ask page's starter questions.

Split out of app/services/assistant.py (#199), which keeps the conversation and the ask flow:
this module only knows the starter questions and which tasks and places their answers cite.
`CannedAnswerer` wraps another `Answerer` for every other question (open/closed: a new answerer
needs no change here).
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, User
from app.schemas.assistant import SourceRef
from app.services.assistant import FALLBACK_ANSWER, Answer, Answerer
from app.services.checklist import OnboardingIncomplete, load_student_checklist

__all__ = ["CannedAnswer", "CannedAnswerer", "canned_answer_for"]


@dataclass(frozen=True)
class CannedAnswer:
    text: str
    # Slugs of the tasks and places the answer is based on; only those that exist (and, for
    # tasks, are on the student's checklist) become sources, in this order.
    task_slugs: tuple[str, ...] = ()
    place_slugs: tuple[str, ...] = ()


# Placeholder wording until the content owners verify it (Q13). Keyed by normalise(question).
# "Do I need a bus pass?" is not here (#191): the answer depends on the school (Dal includes the
# U-Pass in fees), so it comes from the student's own checklist tasks instead.
_CANNED_ANSWERS = {
    "what do i need to bring for my sin appointment?": CannedAnswer(
        "Bring your original passport and your study permit or work permit; copies are not "
        "accepted. Apply in person at a Service Canada Centre and you usually get your SIN the "
        "same day.",
        task_slugs=("sin",),
        place_slugs=("service-canada-halifax",),
    ),
    "how do i activate my gic?": CannedAnswer(
        "Once you are in Canada, visit the bank that holds your GIC with your passport, study "
        "permit and GIC certificate. The bank opens your account and pays out the first part of "
        "the money.",
        task_slugs=("activate-gic", "bank-account"),
    ),
    "where is the nearest service canada?": CannedAnswer(
        "The Service Canada Centre in Halifax handles SIN applications. Check its hours for "
        "today before you go.",
        place_slugs=("service-canada-halifax",),
    ),
}


def _normalise(question: str) -> str:
    return " ".join(question.split()).lower()


def canned_answer_for(question: str) -> CannedAnswer | None:
    return _CANNED_ANSWERS.get(_normalise(question))


class CannedAnswerer:
    """Fixed answers to the starter questions, citing real ids; other questions go to
    `otherwise` (or get the fallback text)."""

    def __init__(self, otherwise: Answerer | None = None) -> None:
        self._otherwise = otherwise

    async def answer(self, db: AsyncSession, user: User, question: str) -> Answer:
        canned = canned_answer_for(question)
        if canned is None:
            if self._otherwise is not None:
                return await self._otherwise.answer(db, user, question)
            return Answer(FALLBACK_ANSWER)
        tasks = await _task_sources(db, user, canned.task_slugs)
        places = await _place_sources(db, canned.place_slugs)
        return Answer(canned.text, tasks + places)


async def _task_sources(db: AsyncSession, user: User, slugs: tuple[str, ...]) -> list[SourceRef]:
    """Only tasks on the student's checklist (#19), so a source never opens a task that doesn't
    apply to them. Library tasks only: personal tasks are private and never a source."""
    if not slugs:
        return []
    try:
        checklist = await load_student_checklist(db, user)
    except OnboardingIncomplete:
        return []
    by_slug = {task.slug: task for task in checklist.tasks}
    return [
        SourceRef(type="task", id=by_slug[slug].id, label=by_slug[slug].title)
        for slug in slugs
        if slug in by_slug
    ]


async def _place_sources(db: AsyncSession, slugs: tuple[str, ...]) -> list[SourceRef]:
    if not slugs:
        return []
    places = await db.scalars(select(Place).where(Place.slug.in_(slugs), Place.is_active))
    by_slug = {place.slug: place for place in places}
    return [
        SourceRef(type="place", id=by_slug[slug].id, label=by_slug[slug].name)
        for slug in slugs
        if slug in by_slug
    ]
