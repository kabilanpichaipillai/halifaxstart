from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

PriorityGroup = Literal["do_now", "do_soon", "explore", "later"]
DeadlineType = Literal["arrival_relative", "fixed_date", "none"]

# Lowercase code name, e.g. "open-a-bank-account". The natural key for seed loading and links.
SLUG_PATTERN = r"^[a-z0-9][a-z0-9_-]*$"
# Letters and underscores, e.g. "settling_in". "personal" is kept for students' own tasks (#21).
CATEGORY_PATTERN = r"^[a-z][a-z_]*$"
CATEGORY_MAX_LENGTH = 30
# The admin task list's search box.
SEARCH_MAX_LENGTH = 100

DocumentName = Annotated[str, Field(min_length=1, max_length=150)]

MAX_DOCUMENTS = 15
MAX_LINKS = 6


class OfficialLink(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    label: str = Field(min_length=1, max_length=100)
    url: str = Field(min_length=1, max_length=500, pattern=r"^https?://\S+$")


class TaskIn(BaseModel):
    """#121: what an admin sends to create or edit a library task (the slug is set once)."""

    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=255)
    short_description: str = Field(min_length=1, max_length=255)
    full_description: str | None = None
    category: str = Field(min_length=1, max_length=CATEGORY_MAX_LENGTH, pattern=CATEGORY_PATTERN)
    priority_group: PriorityGroup
    estimated_time_minutes: int | None = Field(default=None, ge=1, le=10080)
    is_international_only: bool = False
    is_application: bool = False
    place_id: int | None = None
    deadline_type: DeadlineType = "none"
    deadline_days_offset: int | None = Field(default=None, ge=-365, le=3650)
    fixed_deadline_date: date | None = None
    required_documents: list[DocumentName] = Field(default_factory=list, max_length=MAX_DOCUMENTS)
    official_links: list[OfficialLink] = Field(default_factory=list, max_length=MAX_LINKS)
    source_url: str | None = Field(default=None, max_length=500, pattern=r"^https?://\S+$")
    school_ids: list[int] = Field(default_factory=list)
    prerequisite_ids: list[int] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_deadline(self) -> Self:
        """#22: arrival_relative needs an offset, fixed_date needs a date, none keeps neither."""
        if self.deadline_type == "arrival_relative":
            if self.deadline_days_offset is None:
                raise ValueError("A deadline relative to arrival needs a number of days")
            self.fixed_deadline_date = None
        elif self.deadline_type == "fixed_date":
            if self.fixed_deadline_date is None:
                raise ValueError("A fixed deadline needs a date")
            self.deadline_days_offset = None
        else:
            self.deadline_days_offset = None
            self.fixed_deadline_date = None
        return self

    @model_validator(mode="after")
    def check_category(self) -> Self:
        if self.category == "personal":
            raise ValueError("'personal' is reserved for students' own tasks")
        return self


class TaskCreate(TaskIn):
    # Left out, the slug is made from the title.
    slug: str | None = Field(default=None, max_length=100, pattern=SLUG_PATTERN)


class TaskActiveIn(BaseModel):
    is_active: bool


class TaskAdminOut(BaseModel):
    id: int
    slug: str
    title: str
    short_description: str
    full_description: str | None
    category: str
    priority_group: PriorityGroup
    estimated_time_minutes: int | None
    is_international_only: bool
    is_application: bool
    place_id: int | None
    deadline_type: DeadlineType
    deadline_days_offset: int | None
    fixed_deadline_date: date | None
    required_documents: list[str]
    official_links: list[OfficialLink]
    source_url: str | None
    last_verified_at: datetime | None
    is_active: bool
    school_ids: list[int]
    prerequisite_ids: list[int]
    updated_at: datetime | None
    updated_by_email: str | None = None
