from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# The five onboarding screens in order; the slug is the frontend route /onboarding/<slug> (#13).
OnboardingStep = Literal["school", "program", "arrival", "country", "international"]


class OnboardingAnswers(BaseModel):
    """Saved answers; null until answered (program stays null when skipped)."""

    school_id: int | None
    program: str | None
    arrival_date: date | None
    home_country: str | None
    is_international: bool | None


class OnboardingAnswersUpdate(BaseModel):
    """The answers from one screen. Only the fields sent are changed; `program: null` clears it."""

    model_config = ConfigDict(extra="forbid")

    school_id: int | None = None
    program: str | None = Field(default=None, max_length=255)
    arrival_date: date | None = None
    home_country: str | None = None
    is_international: bool | None = None


class OnboardingUpdate(BaseModel):
    answers: OnboardingAnswersUpdate
    # The screen to resume on next time.
    current_step: OnboardingStep


class OnboardingState(BaseModel):
    """Contract: frontend/src/api/mockOnboardingApi.js and frontend/README.md (#13)."""

    answers: OnboardingAnswers
    current_step: OnboardingStep
    completed: bool
