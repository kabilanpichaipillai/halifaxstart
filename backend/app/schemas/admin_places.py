import datetime as dt
from typing import Annotated, Literal, Self, get_args

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.schemas.admin_consulates import MIN_PHONE_DIGITS, PHONE_PATTERN, WEBSITE_PATTERN

PlaceType = Literal[
    "service_canada",
    "access_nova_scotia",
    "bank",
    "clinic",
    "school_office",
    "tax_clinic",
    "campus",
    "grocery",
    "pharmacy",
    "other",
]
PLACE_TYPES: tuple[str, ...] = get_args(PlaceType)
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
MAX_PERIODS_PER_DAY = 4
MAX_HOLIDAYS = 60
MAX_WAIT_MINUTES = 600
TIME_PATTERN = r"^([01][0-9]|2[0-3]):[0-5][0-9]$"
Time = Annotated[str, StringConstraints(pattern=TIME_PATTERN)]


class Period(BaseModel):
    model_config = ConfigDict(extra="forbid")

    opens: Time
    closes: Time

    @model_validator(mode="after")
    def opens_before_closes(self) -> Self:
        if self.opens >= self.closes:
            raise ValueError("Opening time must be before closing time")
        return self


class OpeningHours(BaseModel):
    """Each day is a list of open periods; an empty list (or a missing day) is closed."""

    model_config = ConfigDict(extra="forbid")

    mon: list[Period] = Field(default_factory=list, max_length=MAX_PERIODS_PER_DAY)
    tue: list[Period] = Field(default_factory=list, max_length=MAX_PERIODS_PER_DAY)
    wed: list[Period] = Field(default_factory=list, max_length=MAX_PERIODS_PER_DAY)
    thu: list[Period] = Field(default_factory=list, max_length=MAX_PERIODS_PER_DAY)
    fri: list[Period] = Field(default_factory=list, max_length=MAX_PERIODS_PER_DAY)
    sat: list[Period] = Field(default_factory=list, max_length=MAX_PERIODS_PER_DAY)
    sun: list[Period] = Field(default_factory=list, max_length=MAX_PERIODS_PER_DAY)

    @model_validator(mode="after")
    def periods_do_not_overlap(self) -> Self:
        for day in DAYS:
            periods = sorted(getattr(self, day), key=lambda p: p.opens)
            for earlier, later in zip(periods, periods[1:], strict=False):
                if later.opens < earlier.closes:
                    raise ValueError(f"Opening periods on {day} overlap")
        return self

    def as_json(self) -> dict[str, list[dict[str, str]]]:
        """Every day present, periods earliest first: the shape the student page reads."""
        return {day: self._periods(day) for day in DAYS}

    def _periods(self, day: str) -> list[dict[str, str]]:
        earliest_first = sorted(getattr(self, day), key=lambda p: p.opens)
        return [{"opens": p.opens, "closes": p.closes} for p in earliest_first]


class Closure(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    date: dt.date
    name: str = Field(min_length=1, max_length=100)


class PlaceIn(BaseModel):
    """#56 (A2): everything an admin can change on a place."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=255)
    type: PlaceType
    address: str = Field(min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=30)
    website: str | None = Field(default=None, max_length=500)
    operating_hours: OpeningHours = Field(default_factory=OpeningHours)
    holiday_closures: list[Closure] = Field(default_factory=list, max_length=MAX_HOLIDAYS)
    typical_wait_minutes: int | None = Field(default=None, ge=0, le=MAX_WAIT_MINUTES)
    school_ids: list[int] = Field(default_factory=list)
    notes: str | None = Field(default=None, max_length=2000)
    # "Save & Mark Verified" on edit. A new place is always saved as verified.
    mark_verified: bool = False

    @field_validator("phone", "website", "notes", mode="before")
    @classmethod
    def blank_is_none(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("phone")
    @classmethod
    def phone_is_dialable(cls, phone: str | None) -> str | None:
        if phone is None:
            return phone
        digits = sum(char.isdigit() for char in phone)
        if not PHONE_PATTERN.fullmatch(phone) or digits < MIN_PHONE_DIGITS:
            raise ValueError("Enter a phone number of at least 3 digits")
        return phone

    @field_validator("website")
    @classmethod
    def website_is_https(cls, url: str | None) -> str | None:
        if url is not None and not WEBSITE_PATTERN.fullmatch(url):
            raise ValueError("Website must start with https://")
        return url

    @field_validator("holiday_closures")
    @classmethod
    def one_closure_per_date(cls, closures: list[Closure]) -> list[Closure]:
        dates = [closure.date for closure in closures]
        if len(dates) != len(set(dates)):
            raise ValueError("Each holiday date can only be listed once")
        return sorted(closures, key=lambda closure: closure.date)


class PlaceActiveIn(BaseModel):
    is_active: StrictBool


class PlaceAdminOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    type: str
    address: str | None
    phone: str | None
    website: str | None
    operating_hours: dict[str, list[dict[str, str]]]
    holiday_closures: list[dict[str, str]]
    typical_wait_minutes: int | None
    school_ids: list[int]
    notes: str | None
    last_verified_at: dt.datetime | None
    is_active: bool
    updated_at: dt.datetime | None
    updated_by_email: str | None = None
