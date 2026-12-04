from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.countries import COUNTRY_CODES
from app.models import School, StudentProfile, User
from app.schemas.onboarding import (
    OnboardingAnswers,
    OnboardingAnswersUpdate,
    OnboardingState,
    OnboardingStep,
)

# #13 UI rule: arrival within 12 months either side of today (Halifax time), bounds exclusive.
ARRIVAL_RANGE_YEARS = 1

# Every question except program must be answered before onboarding can be completed.
REQUIRED_ANSWERS = ("school_id", "arrival_date", "home_country", "is_international")


class InvalidAnswer(ValueError):
    """An answer the API refuses (422)."""


def today_in_halifax() -> date:
    return datetime.now(get_settings().tz).date()


# 29 February moves to the 28th in a year without one.
LAST_DAY_OF_SHORT_FEBRUARY = 28


def add_years(day: date, years: int) -> date:
    try:
        return day.replace(year=day.year + years)
    except ValueError:  # 29 February in a non-leap year
        return day.replace(year=day.year + years, day=LAST_DAY_OF_SHORT_FEBRUARY)


def is_arrival_in_range(arrival: date, today: date) -> bool:
    return add_years(today, -ARRIVAL_RANGE_YEARS) < arrival < add_years(today, ARRIVAL_RANGE_YEARS)


async def list_schools(db: AsyncSession) -> list[School]:
    """Active schools in seed order (onboarding question 1 shows them as listed)."""
    result = await db.execute(select(School).where(School.is_active.is_(True)).order_by(School.id))
    return list(result.scalars())


async def get_profile(db: AsyncSession, user: User) -> StudentProfile | None:
    result = await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id))
    return result.scalar_one_or_none()


def to_state(profile: StudentProfile | None) -> OnboardingState:
    if profile is None:
        empty = OnboardingAnswers(
            school_id=None,
            program=None,
            arrival_date=None,
            home_country=None,
            is_international=None,
        )
        return OnboardingState(answers=empty, current_step="school", completed=False)
    return OnboardingState(
        answers=OnboardingAnswers(
            school_id=profile.school_id,
            program=profile.program,
            arrival_date=profile.arrival_date,
            home_country=profile.home_country,
            is_international=profile.is_international,
        ),
        current_step=profile.onboarding_step,
        completed=profile.onboarding_completed_at is not None,
    )


async def get_onboarding(db: AsyncSession, user: User) -> OnboardingState:
    return to_state(await get_profile(db, user))


async def _check_answers(
    db: AsyncSession, answers: OnboardingAnswersUpdate, today: date
) -> dict[str, object]:
    """Validates the fields that were sent and returns them, cleaned, ready to store."""
    values = answers.model_dump(include=answers.model_fields_set)
    _require_answered(values)
    if "school_id" in values:
        await _check_school(db, values["school_id"])
    if "program" in values:
        values["program"] = _clean_program(values["program"])
    if "arrival_date" in values:
        _check_arrival(values["arrival_date"], today)
    if "home_country" in values:
        values["home_country"] = _country_code(values["home_country"])
    return values


def _require_answered(values: dict[str, object]) -> None:
    """Once a question is sent it needs an answer; only the program may be cleared."""
    for field, value in values.items():
        if value is None and field != "program":
            raise InvalidAnswer(f"{field} is required")


async def _check_school(db: AsyncSession, school_id: int) -> None:
    school = await db.get(School, school_id)
    if school is None or not school.is_active:
        raise InvalidAnswer("Unknown school")


def _clean_program(program: str | None) -> str | None:
    """Skip and a blank answer both clear the program."""
    return (program or "").strip() or None


def _check_arrival(arrival: date, today: date) -> None:
    if not is_arrival_in_range(arrival, today):
        raise InvalidAnswer("Arrival date must be within a year of today")


def _country_code(country: str) -> str:
    """ISO alpha-2, upper case, from the list the web app offers."""
    code = country.upper()
    if code not in COUNTRY_CODES:
        raise InvalidAnswer("Unknown country")
    return code


async def save_answers(
    db: AsyncSession,
    user: User,
    answers: OnboardingAnswersUpdate,
    current_step: OnboardingStep,
    today: date | None = None,
) -> OnboardingState:
    """#13: saves one screen's answers and where to resume. Earlier answers are kept."""
    values = await _check_answers(db, answers, today or today_in_halifax())
    profile = await get_profile(db, user)
    if profile is None:
        profile = StudentProfile(user_id=user.id)
        db.add(profile)
    for field, value in values.items():
        setattr(profile, field, value)
    profile.onboarding_step = current_step
    await db.commit()
    return to_state(profile)


async def complete_onboarding(db: AsyncSession, user: User) -> OnboardingState:
    """#13: marks onboarding finished once every required question has an answer."""
    profile = await get_profile(db, user)
    missing = [f for f in REQUIRED_ANSWERS if profile is None or getattr(profile, f) is None]
    if profile is None or missing:
        raise InvalidAnswer(f"Some questions are not answered: {', '.join(missing)}")
    if profile.onboarding_completed_at is None:
        # Stored as naive UTC (CLAUDE.md §9). Redoing onboarding later keeps the first date.
        profile.onboarding_completed_at = datetime.now(UTC).replace(tzinfo=None)
        await db.commit()
    return to_state(profile)
