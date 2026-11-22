from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

# The five sections of the Emergency page, in display order (#63).
EmergencySection = Literal["emergency", "campus_security", "mental_health", "health", "police"]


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
