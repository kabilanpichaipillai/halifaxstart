"""#57/#170 Ask page: the student's conversation, kept in the database.

Answers come from an `Answerer` (see app/services/answerers.py for the model and keyword ones,
#47). `CannedAnswerer` answers the four starter questions; anything else goes to the answerer
it wraps, or gets the "no verified information" fallback.
"""

import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Conversation, Message, Place, User
from app.schemas.assistant import (
    MAX_QUESTION_LENGTH,
    AskOut,
    ConversationOut,
    MessageOut,
    SourceRef,
)
from app.services.assistant_fallback import FALLBACK_ANSWER, fallback_for
from app.services.assistant_usage import check_daily_limit, count_question
from app.services.checklist import OnboardingIncomplete, load_student_checklist
from app.services.guardrails import ADVICE_ANSWER, asks_for_advice, remove_links
from app.services.unanswered_log import log_unanswered

__all__ = [
    "FALLBACK_ANSWER",
    "MAX_QUESTION_LENGTH",
    "Answer",
    "Answerer",
    "AssistantUnavailable",
    "CannedAnswerer",
    "QuestionRejected",
    "ask",
    "canned_answer_for",
    "contains_sin",
    "get_current_conversation",
    "start_new_conversation",
]


# Nine digits, optionally grouped 3-3-3 by spaces or dashes, not part of a longer number
# (so a 3-3-4 phone number is not a SIN).
_SIN = re.compile(r"(?<!\d)\d{3}[ -]?\d{3}[ -]?\d{3}(?!\d)")


class QuestionRejected(ValueError):
    """A question that must not be saved (422), e.g. one containing a SIN."""


class AssistantUnavailable(Exception):
    """No answer right now (503), e.g. the language model is rate limited or down. Nothing is
    saved, so the student can resend the same question with Retry. The message is a short
    reason for logs, never shown to the student."""


def contains_sin(text: str) -> bool:
    """CLAUDE.md §8: never accept, log or store a SIN, so questions holding one are refused."""
    return bool(_SIN.search(text))


@dataclass(frozen=True)
class Answer:
    text: str
    sources: list[SourceRef] = field(default_factory=list)


class Answerer(Protocol):
    async def answer(self, db: AsyncSession, user: User, question: str) -> Answer: ...


@dataclass(frozen=True)
class CannedAnswer:
    text: str
    # Slugs of the tasks and places the answer is based on; only those that exist (and, for
    # tasks, are on the student's checklist) become sources, in this order.
    task_slugs: tuple[str, ...] = ()
    place_slugs: tuple[str, ...] = ()


# Placeholder wording until the content owners verify it (Q13). Keyed by normalise(question).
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
    "do i need a bus pass?": CannedAnswer(
        "Most Halifax schools include a U-Pass in your student fees, so you usually do not need "
        "to buy a bus pass. The task on your checklist explains how to get yours.",
        task_slugs=("bus-pass", "dal-upass"),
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


async def _current_conversation(db: AsyncSession, user: User) -> Conversation | None:
    """The student's newest conversation, with its messages oldest first."""
    return await db.scalar(
        select(Conversation)
        .where(Conversation.user_id == user.id)
        .options(selectinload(Conversation.messages))
        .order_by(Conversation.id.desc())
        .limit(1)
    )


def _conversation_out(conversation: Conversation | None) -> ConversationOut:
    if conversation is None:
        return ConversationOut(id=None, messages=[])
    return ConversationOut(
        id=conversation.id,
        messages=[MessageOut.model_validate(message) for message in conversation.messages],
    )


async def get_current_conversation(db: AsyncSession, user: User) -> ConversationOut:
    return _conversation_out(await _current_conversation(db, user))


async def _answer(db: AsyncSession, user: User, question: str, answerer: Answerer) -> Answer:
    """The answerer's answer, kept within the guardrails (#188)."""
    # Advice questions never reach the answerer, and no link it writes or quotes is kept.
    if asks_for_advice(question):
        return Answer(ADVICE_ANSWER)
    answer = await answerer.answer(db, user, question)
    return Answer(remove_links(answer.text), answer.sources)


async def _unanswered(db: AsyncSession, user: User, question: str, now: datetime) -> Answer:
    """The student's own fallback (#189), with the question logged for admins."""
    fallback = await fallback_for(db, user)
    await log_unanswered(db, question, fallback.student_type, now)
    return Answer(remove_links(fallback.text), fallback.sources)


async def ask(
    db: AsyncSession, user: User, question: str, answerer: Answerer, now: datetime | None = None
) -> AskOut:
    """Saves the question and its answer to the current conversation (started if none)."""
    # Refused with QuestionRejected (a SIN) or DailyLimitReached (today's limit, #52).
    if contains_sin(question):
        raise QuestionRejected(
            "Please don't share your SIN here. Ask your question without the number."
        )
    now = now or datetime.now(UTC)
    await check_daily_limit(db, user.id, now)
    # Answer first: if no answer is possible right now, nothing (not even a new conversation or a
    # use of the daily limit) has been added to the session.
    answer = await _answer(db, user, question, answerer)
    if answer.text == FALLBACK_ANSWER:
        answer = await _unanswered(db, user, question, now)
    conversation = await _current_conversation(db, user)
    if conversation is None:
        conversation = Conversation(user_id=user.id, messages=[])
        db.add(conversation)
    asked = Message(role="student", content=question, sources=[])
    answered = Message(
        role="assistant",
        content=answer.text,
        sources=[source.model_dump() for source in answer.sources],
    )
    conversation.messages.extend([asked, answered])
    await count_question(db, user.id, now)
    await db.commit()
    # created_at is set by the database.
    for message in (asked, answered):
        await db.refresh(message)
    return AskOut(
        question=MessageOut.model_validate(asked), answer=MessageOut.model_validate(answered)
    )


async def start_new_conversation(db: AsyncSession, user: User) -> ConversationOut:
    """A fresh, empty current conversation; the old ones are kept."""
    conversation = Conversation(user_id=user.id)
    db.add(conversation)
    await db.commit()
    return ConversationOut(id=conversation.id, messages=[])
