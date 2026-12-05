"""#47 / #46 / #45: the verified content the assistant may answer from, and which of it a
question is about.

Only admin-written content: library tasks on the student's checklist (with their active guide's
steps) and the active places they point to. Never personal tasks, notes, addresses or profile
answers (CLAUDE.md §7, §8). It is read when the question is asked rather than copied into an
index, so an admin's edit or deactivation counts from the next question (#45 asks for 5 minutes)
and there is nothing to refresh overnight. `rank` is keyword matching; the model answerer gets
every item and matches by meaning itself.
"""

import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import GuidedApplication, GuideStep, Place, Task, User
from app.schemas.assistant import SourceRef
from app.services.checklist import OnboardingIncomplete, load_student_checklist
from app.services.checklist_rules import due_date
from app.services.onboarding import today_in_halifax

# Opening hours are stored per day as mon ... sun (Place.operating_hours, edited in A2).
_DAYS = (
    ("mon", "Monday"),
    ("tue", "Tuesday"),
    ("wed", "Wednesday"),
    ("thu", "Thursday"),
    ("fri", "Friday"),
    ("sat", "Saturday"),
    ("sun", "Sunday"),
)
CLOSURE_WINDOW_DAYS = 60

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


# Words this short keep their final "s" (bus, gas): they are rarely plurals.
_SHORT_WORD_LENGTH = 3


def _stem(word: str) -> str:
    """Crude plural folding (banks -> bank) so singular and plural questions match."""
    if len(word) > _SHORT_WORD_LENGTH and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def _words(text: str) -> set[str]:
    # One letter says nothing: the "s" of "what's" matched every "school's" (#190).
    words = _WORD.findall(text.lower())
    return {_stem(w) for w in words if len(w) > 1 and w not in _STOPWORDS}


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
    close_enough = [pair for pair in scored if pair[0] >= best * RELATIVE_CUTOFF]
    kept = sorted(close_enough, key=lambda pair: pair[0], reverse=True)
    return [item for _, item in kept[:limit]]


# A brief answer (#47): how many sentences of an item the keyword answerer quotes.
BRIEF_SENTENCES = 2
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def best_sentences(text: str, question: str, count: int = BRIEF_SENTENCES) -> str:
    """The `count` sentences sharing most words with the question, in their original order."""
    # Ties go to the earlier sentence, so with no overlap it is the first `count`.
    sentences = _SENTENCE_END.split(text.strip())
    question_words = _words(question)
    scores = [len(_words(sentence) & question_words) for sentence in sentences]
    ranked = sorted(range(len(sentences)), key=lambda i: scores[i], reverse=True)
    return " ".join(sentences[i] for i in sorted(ranked[:count]))


def _screen_lines(screen: dict[str, Any]) -> list[str]:
    return [screen.get("title") or "", *(screen.get("body") or [])]


def _step_lines(step: GuideStep) -> list[str]:
    """A guide screen's wording, plus what a "pause" answer says (e.g. no study permit)."""
    # Lines with a {placeholder} are filled in per student on the guide page, so not here.
    payload = step.content_payload
    pauses = [option["pause"] for option in payload.get("options") or [] if option.get("pause")]
    lines = _screen_lines(payload) + [line for pause in pauses for line in _screen_lines(pause)]
    return [line for line in lines if line and "{" not in line]


def _guide_text(guide: GuidedApplication) -> str:
    lines = [line for step in guide.steps for line in _step_lines(step)]
    return " ".join(line if line.endswith((".", "?", "!")) else f"{line}." for line in lines)


def _task_text(task: Task, arrival: date, guide: GuidedApplication | None = None) -> str:
    parts = [task.short_description, task.full_description or ""]
    if task.required_documents:
        parts.append("Documents to bring: " + ", ".join(task.required_documents) + ".")
    # The student's own date (#22), so "when should I ..." has an answer.
    if (due := due_date(task, arrival)) is not None:
        parts.append(f"Due date: {due:%B} {due.day}, {due.year}.")
    if task.estimated_time_minutes:
        # "Takes about 40 minutes" alone was read by the model as the office's processing time.
        parts.append(f"Doing this task yourself takes about {task.estimated_time_minutes} minutes.")
    if guide is not None:
        parts.append(f"Step-by-step guide: {_guide_text(guide)}")
    return " ".join(part for part in parts if part)


def _hours_text(hours: dict[str, list[dict[str, str]]]) -> str:
    """Each day as e.g. "Monday 08:30–16:00" or "Sunday closed". [] means closed that day; a day
    that isn't in the data is left out, because unknown is not the same as closed."""
    days = []
    for key, name in _DAYS:
        if key not in hours:
            continue
        periods = " and ".join(f"{p['opens']}–{p['closes']}" for p in hours[key])
        days.append(f"{name} {periods or 'closed'}")
    return "; ".join(days)


def _upcoming_closures(closures: list[dict[str, str]], today: date) -> list[str]:
    """Closures from today to CLOSURE_WINDOW_DAYS ahead, soonest first: enough to answer "is it
    open on ...?" without filling the prompt with a whole year of holidays."""
    last = today + timedelta(days=CLOSURE_WINDOW_DAYS)
    dated = ((date.fromisoformat(str(closure["date"])), closure["name"]) for closure in closures)
    upcoming = sorted((day, name) for day, name in dated if today <= day <= last)
    return [f"{name} ({day:%B} {day.day}, {day.year})" for day, name in upcoming]


def _labelled(label: str, value: str | None) -> str:
    """'Label: value.', or nothing when the place doesn't have that detail."""
    return f"{label}: {value}." if value else ""


def _place_text(place: Place, today: date) -> str:
    wait = place.typical_wait_minutes
    closures = _upcoming_closures(place.holiday_closures or [], today)
    parts = [_labelled("Address", place.address), _labelled("Phone", place.phone)]
    parts.append(_labelled("Hours", _hours_text(place.operating_hours or {})))
    parts.append(_labelled("Closed on", ", ".join(closures)))
    parts.append(_labelled("Typical wait", f"{wait} minutes" if wait else None))
    return " ".join(part for part in parts if part)


async def _active_guides(db: AsyncSession, task_ids: list[int]) -> dict[int, GuidedApplication]:
    """Each task's active guide (steps in order), by task id."""
    active = GuidedApplication.task_id.in_(task_ids) & GuidedApplication.is_active
    query = select(GuidedApplication).where(active)
    guides = await db.scalars(query.options(selectinload(GuidedApplication.steps)))
    return {guide.task_id: guide for guide in guides}


def _task_item(task: Task, arrival: date, guide: GuidedApplication | None) -> KnowledgeItem:
    source = SourceRef(type="task", id=task.id, label=task.title)
    return KnowledgeItem(source, _task_text(task, arrival, guide))


async def load_knowledge(
    db: AsyncSession, user: User, today: date | None = None
) -> list[KnowledgeItem]:
    """The student's visible library tasks (with their guides), then the active places those
    tasks point to.
    `today` (Halifax time by default) decides which holiday closures are upcoming."""
    today = today or today_in_halifax()
    try:
        checklist = await load_student_checklist(db, user)
    except OnboardingIncomplete:
        return []
    arrival = checklist.profile.arrival_date
    guides = await _active_guides(db, [t.id for t in checklist.tasks])
    items = [_task_item(t, arrival, guides.get(t.id)) for t in checklist.tasks]
    place_ids = {t.place_id for t in checklist.tasks if t.place_id is not None}
    if place_ids:
        places = await db.scalars(
            select(Place).where(Place.id.in_(place_ids), Place.is_active).order_by(Place.id)
        )
        items += [
            KnowledgeItem(SourceRef(type="place", id=p.id, label=p.name), _place_text(p, today))
            for p in places
        ]
    return items
