from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.schemas.schools import SchoolOut
from app.services.onboarding import list_schools

router = APIRouter(tags=["schools"])


@router.get("/schools", response_model=list[SchoolOut])
async def schools(db: Annotated[AsyncSession, Depends(get_db)]) -> list[SchoolOut]:
    """#13: the schools for onboarding question 1, from the database rather than hard-coded (N4).
    Public: the list is not personal and the sign-up flow may show it before onboarding."""
    return [SchoolOut.model_validate(school) for school in await list_schools(db)]
