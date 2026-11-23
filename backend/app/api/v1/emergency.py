from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import OptionalUser
from app.core.db import get_db
from app.schemas.emergency import EmergencyResponse
from app.services.emergency import get_emergency_info_for

router = APIRouter(tags=["emergency"])


@router.get("/emergency", response_model=EmergencyResponse)
async def emergency(
    user: OptionalUser, db: Annotated[AsyncSession, Depends(get_db)], response: Response
) -> EmergencyResponse:
    """#63/#64: always opens, signed in or not (a bad or expired session counts as signed out).
    For a student with onboarding answers it adds their school's campus rows and the consulate
    for their home country."""
    # #64: an admin's edit shows on the next load; the client keeps its own offline copy.
    response.headers["Cache-Control"] = "no-store"
    return await get_emergency_info_for(db, user)
