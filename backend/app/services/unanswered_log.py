"""#47 (task #189): questions without a verified answer, saved for admins (A7, #52)."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AssistantUnansweredLog

_CLOSING = " ?!."


def normalise_question(question: str) -> str:
    """Lower case, single spaces, without a closing "?", so rewordings of case and spacing
    count as the same question."""
    return " ".join(question.lower().split()).strip(_CLOSING)


async def log_unanswered(db: AsyncSession, question: str, student_type: str, now: datetime) -> None:
    """Counts one more ask. The caller commits it with the saved question and answer."""
    key = normalise_question(question)
    same_query = AssistantUnansweredLog.normalized_query == key
    same_type = AssistantUnansweredLog.student_type == student_type
    row = await db.scalar(select(AssistantUnansweredLog).where(same_query, same_type))
    asked_at = now.astimezone(UTC).replace(tzinfo=None)
    if row is None:
        first = {"question_text": question, "normalized_query": key, "student_type": student_type}
        db.add(AssistantUnansweredLog(**first, occurrence_count=1, last_asked_at=asked_at))
        return
    # Added in SQL, so two students asking at once both count.
    row.occurrence_count = AssistantUnansweredLog.occurrence_count + 1
    row.last_asked_at = asked_at
    # Asked again after an admin marked it addressed: it still has no answer.
    row.is_addressed = False
