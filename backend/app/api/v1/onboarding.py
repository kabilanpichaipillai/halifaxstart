from collections.abc import Awaitable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.api.v1.errors import unprocessable
from app.core.db import get_db
from app.schemas.onboarding import OnboardingState, OnboardingUpdate
from app.services import onboarding as service

router = APIRouter(prefix="/onboarding", tags=["onboarding"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")


async def _http_errors(call: Awaitable[T]) -> T:
    """An answer the rules refuse is a 422 naming it, on save and on finish alike (#176)."""
    try:
        return await call
    except service.InvalidAnswer as error:
        raise unprocessable(error) from error


@router.get("", response_model=OnboardingState)
async def get_onboarding(user: VerifiedUser, db: Db) -> OnboardingState:
    """#13: the student's saved answers and the screen to resume on."""
    return await service.get_onboarding(db, user)


@router.patch("", response_model=OnboardingState)
async def save_onboarding(body: OnboardingUpdate, user: VerifiedUser, db: Db) -> OnboardingState:
    """#13: saves the answers from one screen. 422 for an unknown school or country, an arrival
    date more than a year from today, or a required answer sent as null."""
    return await _http_errors(service.save_answers(db, user, body.answers, body.current_step))


@router.post("/complete", response_model=OnboardingState)
async def complete_onboarding(user: VerifiedUser, db: Db) -> OnboardingState:
    """#13: finishes onboarding; 422 while a required question has no answer."""
    return await _http_errors(service.complete_onboarding(db, user))
