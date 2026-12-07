"""#23 guide API shapes (contract at the top of frontend/src/api/httpGuideApi.js).

Steps keep the field names the guide page and its copy of the rules read (`goTo`, `showsPlace`,
`variesBy`), so the seeded content goes to the page unchanged."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.checklist import TaskRef

StepType = Literal["info", "question", "checklist", "link_out"]
GuideStatus = Literal["not_started", "in_progress", "paused", "completed"]


class GuideLink(BaseModel):
    label: str
    url: str


class GuideSource(BaseModel):
    """Where a step's facts come from and when they were last checked (#24)."""

    label: str
    url: str
    last_verified_at: date


class GuidePause(BaseModel):
    """The screen an option that stops the guide shows (no study permit, wireframe p. 32)."""

    title: str
    body: list[str] = []
    # Opens outside the app, e.g. the international student office.
    link: GuideLink | None = None
    # A checklist task to go to; null when it isn't on the student's checklist.
    task: TaskRef | None = None


class GuideOption(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    value: str
    label: str
    pause: GuidePause | None = None
    go_to: str | None = Field(default=None, alias="goTo")
    finish: bool = False


class GuideStepVariant(BaseModel):
    """What a step shows instead for one answer to an earlier question (#24: online or in
    person). Fields left null keep the step's own content."""

    model_config = ConfigDict(populate_by_name=True)

    title: str | None = None
    body: list[str] | None = None
    link: GuideLink | None = None
    shows_place: bool | None = Field(default=None, alias="showsPlace")


class GuideStepOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    type: StepType
    title: str
    body: list[str] = []
    source: GuideSource
    # question
    options: list[GuideOption] | None = None
    # checklist: "task_documents" = the task's own document list and ticks.
    items: str | None = None
    # checklist: Next waits until every document is ticked (#23); otherwise it's a reminder.
    require_all: bool = Field(default=False, alias="requireAll")
    # link_out
    link: GuideLink | None = None
    # Show the task's office (until the visit pack, #55).
    shows_place: bool = Field(default=False, alias="showsPlace")
    # The earlier question whose answer picks one of `variants`; the page merges it in.
    varies_by: str | None = Field(default=None, alias="variesBy")
    variants: dict[str, GuideStepVariant] | None = None
    # A last screen whose Finish completes the guide (#24 step 6: SIN becomes Applied).
    finish: bool = False


class GuideProgress(BaseModel):
    step: str
    answers: dict[str, str]
    status: GuideStatus


class GuideProgressIn(BaseModel):
    step: str = Field(max_length=50)
    # Only the guide's own option values are accepted (422 otherwise), never free text.
    answers: dict[str, str]


class GuideOut(BaseModel):
    task_id: int
    title: str
    back_label: str
    finished_message: str
    finished_title: str
    finished_body: list[str]
    steps: list[GuideStepOut]
    progress: GuideProgress
