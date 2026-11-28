import datetime as dt
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StrictBool

MIN_DAILY_LIMIT = 1
MAX_DAILY_LIMIT = 1000


class AssistantSummaryOut(BaseModel):
    today_asked: int
    today_unanswered: int
    estimated_cost_cad: float
    daily_limit: int


class UnansweredOut(BaseModel):
    """A question the assistant could not answer. It never says who asked."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    question_text: str
    student_type: str
    occurrence_count: int
    last_asked_at: dt.datetime
    is_addressed: bool


class AddressedIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_addressed: StrictBool


class LimitIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: Annotated[int, Field(strict=True, ge=MIN_DAILY_LIMIT, le=MAX_DAILY_LIMIT)]


class LimitOut(BaseModel):
    daily_limit: int
