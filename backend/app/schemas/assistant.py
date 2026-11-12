"""#57/#170 Ask page (contract: frontend/src/api/httpAssistantApi.js)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# Longest question the Ask box takes (frontend/src/validation/askQuestion.js).
MAX_QUESTION_LENGTH = 500


class SourceRef(BaseModel):
    """A task or place an answer was based on; the client links it to /tasks/{id} or
    /places/{id}. Never an outside URL."""

    type: Literal["task", "place"]
    id: int
    label: str


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: Literal["student", "assistant"]
    # Stored as messages.content (ERD).
    text: str = Field(validation_alias="content")
    created_at: datetime
    sources: list[SourceRef]


class ConversationOut(BaseModel):
    # None until the student's first question: reading the page never creates a row.
    id: int | None
    messages: list[MessageOut]


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=MAX_QUESTION_LENGTH)

    # Spaces around the question don't count towards the limit and aren't saved.
    model_config = ConfigDict(str_strip_whitespace=True)


class AskOut(BaseModel):
    question: MessageOut
    answer: MessageOut
