from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

OrgType = Literal["student_union", "international_office", "other"]


class OrganisationIn(BaseModel):
    """#114: what an admin sends to create or edit an organisation."""

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=150)
    school_id: int
    type: OrgType
    is_verified: bool | None = None


class OrganisationAdminOut(BaseModel):
    id: int
    name: str
    school_id: int
    school_name: str
    type: OrgType
    is_verified: bool
    updated_at: datetime | None
    updated_by_email: str | None = None


class InviteIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class InviteOut(BaseModel):
    email: str
    invite_url: str
    expires_at: datetime
