from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.core.db import get_db
from app.schemas.onboarding import OnboardingState, OnboardingUpdate
from app.services import onboarding as service

router = APIRouter(prefix="/onboarding", tags=["onboarding"])

Db = Annotated[AsyncSession, Depends(get_db)]


def _unprocessable(error: service.InvalidAnswer) -> HTTPException:
    # A plain 422: Starlette renamed the constant between versions.
    return HTTPException(status_code=422, detail=str(error))


@router.get("", response_model=OnboardingState)
async def get_onboarding(user: VerifiedUser, db: Db) -> OnboardingState:
    """#13: the student's saved answers and the screen to resume on."""
    return await service.get_onboarding(db, user)


@router.patch("", response_model=OnboardingState)
async def save_onboarding(body: OnboardingUpdate, user: VerifiedUser, db: Db) -> OnboardingState:
    """#13: saves the answers from one screen. 422 for an unknown school or country, an arrival
    date more than a year from today, or a required answer sent as null."""
    try:
        return await service.save_answers(db, user, body.answers, body.current_step)
    except service.InvalidAnswer as error:
        raise _unprocessable(error) from error


@router.post("/complete", response_model=OnboardingState)
async def complete_onboarding(user: VerifiedUser, db: Db) -> OnboardingState:
    """#13: finishes onboarding; 422 while a required question has no answer."""
    try:
        return await service.complete_onboarding(db, user)
    except service.InvalidAnswer as error:
        raise _unprocessable(error) from error
