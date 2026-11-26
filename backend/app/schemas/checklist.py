from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

# #21 status selector. "applied" is only accepted on application tasks.
TaskStatus = Literal["not_started", "in_progress", "applied", "done"]
PriorityGroup = Literal["do_now", "do_soon", "explore", "later"]
DeadlineState = Literal["none", "ok", "warning", "overdue"]


class TaskRef(BaseModel):
    id: int
    title: str


class ChecklistItem(BaseModel):
    """One row of the checklist (contract: frontend/src/api/httpChecklistApi.js)."""

    id: int
    title: str
    short_description: str
    category: str
    # The task's usual group; effective_group is where it shows today (#168).
    priority_group: PriorityGroup
    estimated_time_minutes: int | None
    is_personal: bool
    # Whether "Applied" may be chosen (#21).
    is_application: bool
    due_date: date | None
    status: TaskStatus
    locked: bool
    blocked_by: list[TaskRef]
    # #168, in Halifax time: due within 7 days or overdue (and unfinished) -> do_now.
    effective_group: PriorityGroup
    # #22: none (no due date) | ok | warning (due within 3 days) | overdue; finished = never late.
    deadline_state: DeadlineState


class Progress(BaseModel):
    """#168 "X of Y done": every task on the list counts, personal ones included (#21)."""

    done: int
    total: int


class ChecklistOut(BaseModel):
    display_name: str | None
    tasks: list[ChecklistItem]
    progress: Progress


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


class OfficialLink(BaseModel):
    label: str
    url: str


class OpeningHours(BaseModel):
    opens: str
    closes: str


class HolidayClosure(BaseModel):
    date: date
    name: str


class PlaceOut(BaseModel):
    """The office block on the task page; office details live on the Place (Q10)."""

    name: str
    address: str | None
    phone: str | None
    # mon … sun, each a list of opening periods in Halifax time; [] = closed that day.
    operating_hours: dict[str, list[OpeningHours]]
    holiday_closures: list[HolidayClosure]


class TaskDetail(ChecklistItem):
    """#18 task page: the checklist row plus the page body."""

    full_description: str
    required_documents: list[str]
    # Only names still in required_documents, in that order.
    ticked_documents: list[str]
    official_links: list[OfficialLink]
    source_url: str | None
    # The day an admin last checked the content; null = not verified yet.
    last_verified_at: date | None
    # Whether "Start guided application" shows (#23).
    has_guide: bool
    place: PlaceOut | None


class DocumentTick(BaseModel):
    document: str
    ticked: StrictBool


class DocumentTicksOut(BaseModel):
    id: int
    ticked_documents: list[str]
