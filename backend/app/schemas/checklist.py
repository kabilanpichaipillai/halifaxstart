from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

# #21 status selector. "applied" is only accepted on application tasks.
TaskStatus = Literal["not_started", "in_progress", "applied", "done"]
PriorityGroup = Literal["do_now", "do_soon", "explore", "later"]


class TaskRef(BaseModel):
    id: int
    title: str


class ChecklistItem(BaseModel):
    """One row of the checklist (contract: frontend/src/api/httpChecklistApi.js)."""

    id: int
    title: str
    short_description: str
    category: str
    # The task's usual group; the client promotes tasks due within 7 days to do_now (#17).
    priority_group: PriorityGroup
    estimated_time_minutes: int | None
    is_personal: bool
    # Whether "Applied" may be chosen (#21).
    is_application: bool
    due_date: date | None
    status: TaskStatus
    locked: bool
    blocked_by: list[TaskRef]


class ChecklistOut(BaseModel):
    display_name: str | None
    tasks: list[ChecklistItem]


class StatusUpdate(BaseModel):
    status: TaskStatus


class StatusResult(BaseModel):
    id: int
    status: TaskStatus
    # Tasks this change just unlocked, for the next-step toast (#61); empty on undo.
    unlocked: list[TaskRef]


class PersonalTaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(max_length=255)
    due_date: date | None = None
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, title: str) -> str:
        title = title.strip()
        if not title:
            raise ValueError("Title is required")
        return title


class PersonalTaskUpdate(PersonalTaskCreate):
    """#21 edit: the same three fields and limits as adding one; the status is left alone."""


class PersonalTaskOut(BaseModel):
    id: int
    title: str
    due_date: date | None
    notes: str | None
    status: TaskStatus
