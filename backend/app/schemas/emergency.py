import re
from datetime import datetime
from typing import Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

# The five sections of the Emergency page, in display order (#63).
EmergencySection = Literal["emergency", "campus_security", "mental_health", "health", "police"]
SECTION_ORDER: tuple[str, ...] = get_args(EmergencySection)


class SchoolSummary(BaseModel):
    short_name: str
    name: str


class EmergencyContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    section: EmergencySection
    name: str
    phone: str
    last_verified_at: datetime | None


class ConsulateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    country_code: str
    country_name: str
    office_name: str
    city: str
    address: str
    phone: str
    email: str | None
    official_url: str


class EmergencyResponse(BaseModel):
    """Contract: frontend/src/api/httpEmergencyApi.js. Small, so the client can cache it offline."""

    school: SchoolSummary | None
    contacts: list[EmergencyContactOut]
    home_country: str | None
    # #64: null when there is no active record, so the client shows the directory link instead.
    consulate: ConsulateOut | None
    # #64: every active consulate, by country name, for the "All consulates" box and its search.
    # Part of this payload (not a separate route) so it is saved for offline use with the rest
    # of the page.
    consulates: list[ConsulateOut]
    # #64: the box lists only these countries (Group 6's 15) until the student searches.
    featured_country_codes: list[str]


# --- A10 admin (#118/#162) ---

# Tap-to-dial numbers: digits with the usual separators, from 3-digit lines (911, 811, 988) up.
PHONE_PATTERN = re.compile(r"^\+?[0-9][0-9 ().-]*$")
MIN_PHONE_DIGITS = 3


class EmergencyContactIn(BaseModel):
    """What an admin saves for one row of the Emergency page."""

    model_config = ConfigDict(extra="forbid")

    section: EmergencySection
    name: str = Field(max_length=255)
    phone: str = Field(max_length=30)
    # null = every student sees it (911, 811, ...); otherwise one school's campus row.
    school_id: int | None = None
    sort_order: int = Field(default=0, ge=0, le=10_000)
    # "Save & Mark Verified" on edit. A new number is always saved as verified.
    mark_verified: bool = False

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, name: str) -> str:
        name = name.strip()
        if not name:
            raise ValueError("Name is required")
        return name

    @field_validator("phone")
    @classmethod
    def phone_is_dialable(cls, phone: str) -> str:
        phone = phone.strip()
        digits = sum(char.isdigit() for char in phone)
        if not PHONE_PATTERN.match(phone) or digits < MIN_PHONE_DIGITS:
            raise ValueError("Enter a phone number of at least 3 digits")
        return phone


class EmergencyContactActiveIn(BaseModel):
    is_active: StrictBool


class EmergencyContactAdminOut(BaseModel):
    """One row of the admin list: the page's fields plus where it shows and who last saved it."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    section: EmergencySection
    name: str
    phone: str
    school_id: int | None
    school_short_name: str | None
    sort_order: int
    last_verified_at: datetime | None
    is_active: bool
    updated_at: datetime | None
    updated_by_email: str | None
