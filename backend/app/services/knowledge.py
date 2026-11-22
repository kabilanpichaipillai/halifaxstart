"""#47 / #46: the verified content the assistant may answer from, and which of it a question is
about.

Only library tasks on the student's checklist and the active places they point to: never
personal tasks, notes, addresses or profile answers (CLAUDE.md §7, §8). Retrieval is plain
keyword ranking for now; embeddings (F5.3, `knowledge_chunks`) can replace `rank` later without
changing the answerers.
"""

import re
from dataclasses import dataclass
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, Task, User
from app.schemas.assistant import SourceRef
from app.services.checklist import OnboardingIncomplete, load_student_checklist
from app.services.checklist_rules import due_date

# A title word counts this much more than a word in the body, so "bus pass" finds the bus pass
# task before tasks that only mention buses.
TITLE_WEIGHT = 3
# Items scoring under this share of the best match are noise, not sources.
RELATIVE_CUTOFF = 0.5
DEFAULT_LIMIT = 3

# Words that say nothing about which task is meant. "halifax" is here because every task is
# about Halifax.
_STOPWORDS = frozenset(
    """a about after an and any are as at be before can could do does for from get go have how
    i if in is it its me my need of on or should so than that the then there this to up was
    we what when where which who why will with would you your halifax""".split()
)
_WORD = re.compile(r"[a-z0-9]+")


@dataclass(frozen=True)
class KnowledgeItem:
    source: SourceRef
    text: str


def _stem(word: str) -> str:
    """Crude plural folding (banks -> bank) so singular and plural questions match."""
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def _words(text: str) -> set[str]:
    return {_stem(w) for w in _WORD.findall(text.lower()) if w not in _STOPWORDS}


def _score(item: KnowledgeItem, question_words: set[str]) -> int:
    title, body = _words(item.source.label), _words(item.text)
    return sum(TITLE_WEIGHT if w in title else 1 if w in body else 0 for w in question_words)


def rank(
    items: list[KnowledgeItem], question: str, limit: int = DEFAULT_LIMIT
) -> list[KnowledgeItem]:
    """The items the question is about, best first; [] when nothing matches."""
    question_words = _words(question)
    scored = [(score, item) for item in items if (score := _score(item, question_words)) > 0]
    if not scored:
        return []
    best = max(score for score, _ in scored)
    # sorted() is stable, so equal scores keep checklist order.
    kept = sorted(
        (pair for pair in scored if pair[0] >= best * RELATIVE_CUTOFF),
        key=lambda pair: pair[0],
        reverse=True,
    )
    return [item for _, item in kept[:limit]]


def _task_text(task: Task, arrival: date) -> str:
    parts = [task.short_description, task.full_description or ""]
    if task.required_documents:
        parts.append("Documents to bring: " + ", ".join(task.required_documents) + ".")
    # The student's own date (#22), so "when should I ..." has an answer.
    if (due := due_date(task, arrival)) is not None:
        parts.append(f"Due date: {due:%B} {due.day}, {due.year}.")
    if task.estimated_time_minutes:
        # "Takes about 40 minutes" alone was read by the model as the office's processing time.
        parts.append(f"Doing this task yourself takes about {task.estimated_time_minutes} minutes.")
    return " ".join(part for part in parts if part)


def _place_text(place: Place) -> str:
    parts = [f"Address: {place.address}." if place.address else ""]
    if place.phone:
        parts.append(f"Phone: {place.phone}.")
    if place.typical_wait_minutes:
        parts.append(f"Typical wait: {place.typical_wait_minutes} minutes.")
    return " ".join(part for part in parts if part)


async def load_knowledge(db: AsyncSession, user: User) -> list[KnowledgeItem]:
    """The student's visible library tasks, then the active places those tasks point to."""
    try:
        checklist = await load_student_checklist(db, user)
    except OnboardingIncomplete:
        return []
    arrival = checklist.profile.arrival_date
    items = [
        KnowledgeItem(SourceRef(type="task", id=t.id, label=t.title), _task_text(t, arrival))
        for t in checklist.tasks
    ]
    place_ids = {t.place_id for t in checklist.tasks if t.place_id is not None}
    if place_ids:
        places = await db.scalars(
            select(Place).where(Place.id.in_(place_ids), Place.is_active).order_by(Place.id)
        )
        items += [
            KnowledgeItem(SourceRef(type="place", id=p.id, label=p.name), _place_text(p))
            for p in places
        ]
    return items
