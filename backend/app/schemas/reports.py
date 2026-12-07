from datetime import datetime
from typing import Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.problem_report import REPORT_COMMENT_MAX_LENGTH
from app.schemas.checklist import TaskRef

ReportReason = Literal["wrong_information", "scam", "spam", "harassment", "other"]
ReportStatus = Literal["open", "resolved", "dismissed"]
ReportAction = Literal["resolve", "dismiss", "hide"]


class ProblemReportIn(BaseModel):
    """#111: the student's report form."""

    model_config = ConfigDict(extra="forbid")

    reason: ReportReason
    comment: str | None = Field(default=None, max_length=REPORT_COMMENT_MAX_LENGTH)

    @field_validator("comment", mode="before")
    @classmethod
    def blank_comment_is_none(cls, comment: Any) -> Any:
        if isinstance(comment, str):
            return comment.strip() or None
        return comment

    @model_validator(mode="after")
    def other_needs_a_comment(self) -> Self:
        if self.reason == "other" and self.comment is None:
            raise ValueError("Tell us what's wrong when the reason is Other")
        return self


class ProblemReportOut(BaseModel):
    """What the student gets back: their (possibly updated) open report."""

    id: int
    reason: ReportReason
    comment: str | None
    status: ReportStatus


class ReportActionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: ReportAction


class ReportQueueRow(BaseModel):
    """#112 (A5): one row of the report queue. Anonymous: no reporter."""

    id: int
    task: TaskRef
    reason: ReportReason
    comment: str | None
    status: ReportStatus
    created_at: datetime
    updated_at: datetime
    action_taken: str | None
    handled_by_email: str | None
    resolved_at: datetime | None
