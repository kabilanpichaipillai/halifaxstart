from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictBool, field_validator

from app.core.countries import COUNTRY_CODES
from app.schemas.emergency import ConsulateOut
from app.schemas.validators import DialablePhone, HttpsUrl

# Canadian students have no foreign consulate, so the page hides the section for them.
DOMESTIC_COUNTRY_CODE = "CA"


class ConsulateIn(BaseModel):
    """#64 (A4): what an admin can change on a consulate. The country stays fixed: moving a
    record would make the seed add the old country again."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    office_name: str = Field(min_length=1, max_length=255)
    city: str = Field(min_length=1, max_length=100)
    address: str = Field(min_length=1, max_length=255)
    phone: DialablePhone = Field(max_length=30)
    email: EmailStr | None = Field(default=None, max_length=255)
    official_url: HttpsUrl = Field(max_length=500)
    # "Save & Mark Verified" on edit. A new consulate is always saved as verified.
    mark_verified: bool = False

    @field_validator("email", mode="before")
    @classmethod
    def blank_email_is_none(cls, email: object) -> object:
        return None if isinstance(email, str) and not email.strip() else email


class ConsulateCreate(ConsulateIn):
    country_code: str
    country_name: str = Field(min_length=1, max_length=100)

    @field_validator("country_code")
    @classmethod
    def country_is_foreign(cls, code: str) -> str:
        code = code.upper()
        if code not in COUNTRY_CODES or code == DOMESTIC_COUNTRY_CODE:
            raise ValueError("Pick a country other than Canada from the list")
        return code


class ConsulateActiveIn(BaseModel):
    is_active: StrictBool


class ConsulateAdminOut(ConsulateOut):
    """The student page's fields plus whether it shows there and who last saved it."""

    id: int
    is_active: bool
    last_verified_at: datetime | None
    updated_at: datetime | None
    updated_by_email: str | None = None
