"""#57/#170 Ask page: the student's conversation, kept in the database.

Answers come from an `Answerer`: app/services/answerers.py has the model and keyword ones (#47),
app/services/canned_answers.py the starter questions (split out of this module in #199). This
module keeps the conversation and the ask flow: SIN refusal, daily limit, guardrails, the logged
fallback and saving both messages.
"""

import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Conversation, Message, User
from app.schemas.assistant import (
    MAX_QUESTION_LENGTH,
    AskOut,
    ConversationOut,
    MessageOut,
    SourceRef,
)
from app.services.assistant_fallback import FALLBACK_ANSWER, fallback_for
from app.services.assistant_usage import check_daily_limit, count_question
from app.services.guardrails import ADVICE_ANSWER, asks_for_advice, remove_links
from app.services.unanswered_log import log_unanswered

__all__ = [
    "FALLBACK_ANSWER",
    "MAX_QUESTION_LENGTH",
    "Answer",
    "Answerer",
    "AssistantUnavailable",
    "QuestionRejected",
    "ask",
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
