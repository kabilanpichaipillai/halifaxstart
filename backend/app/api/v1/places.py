from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.core.db import get_db
from app.schemas.places import PlaceDetail
from app.services import places as service

router = APIRouter(prefix="/places", tags=["places"])

Db = Annotated[AsyncSession, Depends(get_db)]


@router.get(
    "/{place_id}",
    response_model=PlaceDetail,
    responses={status.HTTP_404_NOT_FOUND: {"description": "None"}},
)
async def get_place(place_id: int, _user: VerifiedUser, db: Db) -> PlaceDetail:
    """#57: the page an Ask source chip opens; 404 for an unknown or deactivated place."""
    try:
        return await service.get_place(db, place_id)
    except service.PlaceNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Place not found") from error
