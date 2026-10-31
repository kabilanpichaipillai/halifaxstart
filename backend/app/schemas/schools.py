from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SchoolOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    short_name: str
    name: str


class SchoolIn(BaseModel):
    """#160: what an admin sends to create or edit a school."""

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=150)
    short_name: str = Field(min_length=1, max_length=20)
    city: str | None = Field(default=None, max_length=100)
    website: str | None = Field(default=None, max_length=255)
    includes_transit_pass: bool = False
    is_active: bool | None = None

    @field_validator("city", "website")
    @classmethod
    def blank_is_none(cls, value: str | None) -> str | None:
        return value or None


class SchoolActiveIn(BaseModel):
    is_active: bool


class SchoolAdminOut(SchoolOut):
    city: str | None
    website: str | None
    includes_transit_pass: bool
    is_active: bool
    updated_at: datetime | None
    updated_by_email: str | None = None
