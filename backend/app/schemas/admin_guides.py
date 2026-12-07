"""#110 (A9) admin guide editor shapes (contract at the top of
frontend/src/api/httpGuidesAdminApi.js).

A guide is edited whole, in the shape guides.json uses, so the student guide player reads an
admin's guide exactly as it reads the seeded one (AC5). Field names follow the guide page
(`goTo`, `variesBy`, `showsPlace`). Only fixed choices exist: no step type takes typed input, so
a SIN can never be entered through a guide (CLAUDE.md §8)."""

from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StrictBool

from app.schemas.checklist import TaskRef
from app.schemas.guides import StepType

# step_key is String(50); lower case so ids read well in saved progress and goTo.
StepId = Annotated[str, Field(min_length=1, max_length=50, pattern=r"^[a-z0-9][a-z0-9_-]*$")]
Label = Annotated[str, Field(min_length=1, max_length=255)]
Paragraph = Annotated[str, Field(min_length=1, max_length=2000)]
Url = Annotated[str, Field(min_length=1, max_length=500, pattern=r"^https?://")]

MAX_STEPS = 30
MAX_PARAGRAPHS = 10


# Every editor input refuses unknown fields and accepts both `goTo` and `go_to`. Shared as a
# config, not a base class: the models have nothing else in common to inherit.
STRICT_INPUT = ConfigDict(extra="forbid", populate_by_name=True)


class GuideLinkIn(BaseModel):
    model_config = STRICT_INPUT

    label: Label
    url: Url


class GuideSourceIn(BaseModel):
    model_config = STRICT_INPUT

    label: Label
    url: Url
    last_verified_at: date


class GuidePauseIn(BaseModel):
    """What a choice that stops the guide shows. `task` is a task slug to link to."""

    model_config = STRICT_INPUT

    title: Label
    body: list[Paragraph] = Field(default=[], max_length=MAX_PARAGRAPHS)
    link: GuideLinkIn | None = None
    task: str | None = Field(default=None, max_length=100)


class GuideOptionIn(BaseModel):
    """One fixed choice. At most one of pause, goTo and finish decides where it leads; with none
    the guide carries on to the next step."""

    model_config = STRICT_INPUT

    value: StepId
    label: Label
    pause: GuidePauseIn | None = None
    go_to: StepId | None = Field(default=None, alias="goTo")
    finish: bool = False


class GuideVariantIn(BaseModel):
    model_config = STRICT_INPUT

    title: Label | None = None
    body: list[Paragraph] | None = Field(default=None, max_length=MAX_PARAGRAPHS)
    link: GuideLinkIn | None = None
    shows_place: bool | None = Field(default=None, alias="showsPlace")


class GuideStepAdmin(BaseModel):
    """One screen, as saved and as the editor shows it."""

    model_config = STRICT_INPUT

    id: StepId
    type: StepType
    title: Label
    body: list[Paragraph] = Field(default=[], max_length=MAX_PARAGRAPHS)
    source: GuideSourceIn
    options: list[GuideOptionIn] | None = Field(default=None, max_length=6)
    items: str | None = Field(default=None, pattern=r"^task_documents$")
    # #23: a checklist can keep Next off until every document is ticked (default: a reminder).
    require_all: StrictBool = Field(default=False, alias="requireAll")
    link: GuideLinkIn | None = None
    shows_place: bool = Field(default=False, alias="showsPlace")
    varies_by: StepId | None = Field(default=None, alias="variesBy")
    variants: dict[str, GuideVariantIn] | None = None
    finish: bool = False


class GuideIn(BaseModel):
    model_config = STRICT_INPUT

    title: Label
    back_label: Label
    finished_message: Label
    finished_title: Label
    finished_body: list[Paragraph] = Field(default=[], max_length=MAX_PARAGRAPHS)
    steps: list[GuideStepAdmin] = Field(min_length=1, max_length=MAX_STEPS)


class GuideCreate(GuideIn):
    """A new guide for a task that has none (one guide per task)."""

    task_id: int


class GuideActiveIn(BaseModel):
    is_active: StrictBool


class GuideAdminRow(BaseModel):
    """One row of the admin guide list."""

    id: int
    slug: str
    task: TaskRef
    title: str
    step_count: int
    is_active: bool
    version: int
    updated_at: datetime | None


class GuideAdminOut(GuideAdminRow):
    back_label: str
    finished_message: str
    finished_title: str
    finished_body: list[str]
    steps: list[GuideStepAdmin]
