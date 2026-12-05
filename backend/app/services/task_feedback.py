"""#59 "Was this helpful?": one answer per student per library task, changeable."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import TaskFeedback, User
from app.schemas.feedback import TaskFeedbackIn, TaskFeedbackOut
from app.services.assistant import contains_sin
from app.services.checklist import StatusNotAllowed, TaskNotFound, load_student_checklist

NO_ANSWER = TaskFeedbackOut(is_helpful=None, comment=None)


async def _visible_task_id(db: AsyncSession, user: User, task_id: int) -> int:
    """#19: feedback only on tasks on the student's checklist; others are a 404."""
    checklist = await load_student_checklist(db, user)
    if task_id not in checklist.visible_ids:
        raise TaskNotFound
    return task_id


async def _row(db: AsyncSession, user: User, task_id: int) -> TaskFeedback | None:
    theirs = (TaskFeedback.user_id == user.id) & (TaskFeedback.task_id == task_id)
    return await db.scalar(select(TaskFeedback).where(theirs))


def _out(row: TaskFeedback) -> TaskFeedbackOut:
    return TaskFeedbackOut(is_helpful=row.is_helpful, comment=row.comment)


async def get_feedback(db: AsyncSession, user: User, task_id: int) -> TaskFeedbackOut:
    row = await _row(db, user, await _visible_task_id(db, user, task_id))
    return _out(row) if row else NO_ANSWER


async def save_feedback(
    db: AsyncSession, user: User, task_id: int, answer: TaskFeedbackIn
) -> TaskFeedbackOut:
    """Replaces any earlier answer (one row per student per task)."""
    task_id = await _visible_task_id(db, user, task_id)
    # CLAUDE.md §8: never store a SIN, even in a comment.
    if answer.comment and contains_sin(answer.comment):
        raise StatusNotAllowed("Please don't include a Social Insurance Number")
    row = await _row(db, user, task_id)
    if row is None:
        row = TaskFeedback(user_id=user.id, task_id=task_id)
        db.add(row)
    row.is_helpful = answer.is_helpful
    row.comment = answer.comment
    await db.commit()
    return _out(row)
