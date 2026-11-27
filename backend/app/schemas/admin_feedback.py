from datetime import datetime

from pydantic import BaseModel

from app.schemas.checklist import TaskRef


class FeedbackRow(BaseModel):
    """#49 (A6): one task's Was this helpful? totals."""

    task: TaskRef
    # Turned-off tasks keep their feedback, so the admin can see why they were hidden.
    is_active: bool
    helpful: int
    not_helpful: int
    responses: int
    # Whole number, rounded half up; null with no responses.
    percent_helpful: int | None
    comment_count: int


class FeedbackRanking(BaseModel):
    """`ranked` is worst first; tasks with fewer than `min_responses` wait in `not_enough_data`."""

    min_responses: int
    ranked: list[FeedbackRow]
    not_enough_data: list[FeedbackRow]


class FeedbackComment(BaseModel):
    """Anonymous: what was said and when, never who said it."""

    is_helpful: bool
    comment: str
    updated_at: datetime


class TaskFeedbackDetail(FeedbackRow):
    """One task's totals and every comment, newest first."""

    comments: list[FeedbackComment]
