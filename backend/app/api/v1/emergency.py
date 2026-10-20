from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.schemas.emergency import EmergencyResponse
from app.services.emergency import get_emergency_info

router = APIRouter(tags=["emergency"])


@router.get("/emergency", response_model=EmergencyResponse)
async def emergency(db: Annotated[AsyncSession, Depends(get_db)]) -> EmergencyResponse:
    """#63/#64: works signed out. Campus rows and the consulate follow the student's profile once
    sign-in (#127) and onboarding (#13) exist; until then school, home_country and consulate are
    null.
    """
    return await get_emergency_info(db)
