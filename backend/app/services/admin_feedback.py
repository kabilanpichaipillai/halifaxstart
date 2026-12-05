"""#49 (A6) feedback ranking: tasks ranked by how unhelpful students found them (#59 answers).

Comments are anonymous: nothing here reads or returns who answered. Personal tasks have no
feedback (task_feedback only points at library tasks), so they can never appear.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import ColumnElement, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Task, TaskFeedback
from app.schemas.admin_feedback import (
    FeedbackComment,
    FeedbackRanking,
    FeedbackRow,
    TaskFeedbackDetail,
)
from app.schemas.checklist import TaskRef

# The client: tasks with fewer responses go in a separate "Not enough data yet" list.
MIN_RESPONSES = 3
PERCENT = 100
WHOLE = Decimal(1)


class FeedbackTaskNotFound(Exception):
    pass


@dataclass(frozen=True)
class Counts:
    helpful: int = 0
    not_helpful: int = 0
    comments: int = 0

    @property
    def responses(self) -> int:
        return self.helpful + self.not_helpful


def percent_helpful(helpful: int, responses: int) -> int | None:
    """Whole percent, rounded half up (1 of 8 is 13); None with no responses. Decimal, because
    round() rounds halves to even (12.5 would become 12)."""
    if responses == 0:
        return None
    share = Decimal(helpful * PERCENT) / responses
    return int(share.quantize(WHOLE, rounding=ROUND_HALF_UP))


def _row(task: TaskRef, is_active: bool, counts: Counts) -> FeedbackRow:
    return FeedbackRow(
        task=task,
        is_active=is_active,
        helpful=counts.helpful,
        not_helpful=counts.not_helpful,
        responses=counts.responses,
        percent_helpful=percent_helpful(counts.helpful, counts.responses),
        comment_count=counts.comments,
    )


def rank(rows: list[FeedbackRow]) -> FeedbackRanking:
    """Worst first: lowest % helpful, then the most thumbs down, then by title. Tasks still short
    of MIN_RESPONSES are listed apart, most responses first, then by title."""
    ranked = [row for row in rows if row.responses >= MIN_RESPONSES]
    waiting = [row for row in rows if row.responses < MIN_RESPONSES]
    ranked.sort(key=lambda r: (r.percent_helpful, -r.not_helpful, r.task.title))
    waiting.sort(key=lambda r: (-r.responses, r.task.title))
    return FeedbackRanking(min_responses=MIN_RESPONSES, ranked=ranked, not_enough_data=waiting)


# A comment that is only spaces counts as none (the student API already stores it as null).
_HAS_COMMENT = func.trim(func.coalesce(TaskFeedback.comment, "")) != ""
_HELPFUL = TaskFeedback.is_helpful.is_(True)
# Comments newest first, by when the answer was last saved.
_NEWEST_FIRST = (TaskFeedback.updated_at.desc(), TaskFeedback.id.desc())


def _how_many(condition: ColumnElement[bool]) -> ColumnElement[int]:
    return func.sum(case((condition, 1), else_=0))


def _how_many_not(condition: ColumnElement[bool]) -> ColumnElement[int]:
    return func.sum(case((condition, 0), else_=1))


async def _counts(db: AsyncSession, task_id: int | None = None) -> dict[int, Counts]:
    totals = (_how_many(_HELPFUL), _how_many_not(_HELPFUL), _how_many(_HAS_COMMENT))
    query = select(TaskFeedback.task_id, *totals).group_by(TaskFeedback.task_id)
    if task_id is not None:
        query = query.where(TaskFeedback.task_id == task_id)
    rows = await db.execute(query)
    return {tid: Counts(int(up), int(down), int(said)) for tid, up, down, said in rows}


async def feedback_ranking(db: AsyncSession) -> FeedbackRanking:
    """Every active task, plus any turned-off task that still has feedback."""
    counts = await _counts(db)
    shown = or_(Task.is_active.is_(True), Task.id.in_(counts.keys()))
    tasks = await db.execute(select(Task.id, Task.title, Task.is_active).where(shown))
    rows = [
        _row(TaskRef(id=tid, title=title), active, counts.get(tid, Counts()))
        for tid, title, active in tasks
    ]
    return rank(rows)


async def task_feedback_detail(db: AsyncSession, task_id: int) -> TaskFeedbackDetail:
    """One task's totals and its comments, newest first (by when the answer was last saved)."""
    task = await db.get(Task, task_id)
    if task is None:
        raise FeedbackTaskNotFound
    counts = (await _counts(db, task_id)).get(task_id, Counts())
    commented = select(TaskFeedback).where(TaskFeedback.task_id == task_id, _HAS_COMMENT)
    rows = await db.scalars(commented.order_by(*_NEWEST_FIRST))
    comments = [
        FeedbackComment(is_helpful=r.is_helpful, comment=r.comment, updated_at=r.updated_at)
        for r in rows
    ]
    row = _row(TaskRef(id=task.id, title=task.title), task.is_active, counts)
    return TaskFeedbackDetail(**row.model_dump(), comments=comments)
