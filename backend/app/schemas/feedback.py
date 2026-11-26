from typing import Any

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

from app.models.task_feedback import COMMENT_MAX_LENGTH


class TaskFeedbackIn(BaseModel):
    """#59: the student's whole answer; saving again replaces it (send the comment again to keep
    it when only the thumb changes)."""

    model_config = ConfigDict(extra="forbid")

    is_helpful: StrictBool
    comment: str | None = Field(default=None, max_length=COMMENT_MAX_LENGTH)

    @field_validator("comment", mode="before")
    @classmethod
    def blank_comment_is_none(cls, comment: Any) -> Any:
        # Trimmed before the length check, so surrounding spaces don't count against the limit.
        if isinstance(comment, str):
            return comment.strip() or None
        return comment


class TaskFeedbackOut(BaseModel):
    """Both null before the student has answered."""

    is_helpful: bool | None
    comment: str | None
