from typing import Any

from pydantic import BaseModel, ConfigDict, StrictBool, field_validator


class NotificationSwitches(BaseModel):
    """#185 (#62): the Notifications page's three email switches."""

    deadline_reminders: bool
    next_step_emails: bool
    weekly_summary: bool


class NotificationSwitchesUpdate(BaseModel):
    """Only the switches sent are changed; the page saves one switch at a time."""

    model_config = ConfigDict(extra="forbid")

    deadline_reminders: StrictBool | None = None
    next_step_emails: StrictBool | None = None
    weekly_summary: StrictBool | None = None

    @field_validator("*")
    @classmethod
    def not_null(cls, value: Any) -> Any:
        # A switch is on or off; null would otherwise read as "leave it as it is".
        if value is None:
            raise ValueError("must be true or false")
        return value
