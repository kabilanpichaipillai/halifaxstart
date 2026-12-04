"""#56 (A2): admin Places endpoints. List, add, edit and turn on or off."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.api.v1.errors import unprocessable
from app.core.db import get_db
from app.schemas.admin_places import PlaceActiveIn, PlaceAdminOut, PlaceIn
from app.services import admin_places as service

router = APIRouter(prefix="/admin/places", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]

NOT_FOUND = HTTPException(status.HTTP_404_NOT_FOUND, "Place not found")
DUPLICATE = "A place with that name and address already exists"


@router.get("", response_model=list[PlaceAdminOut])
async def list_places(admin: AdminUser, db: Db) -> list[PlaceAdminOut]:
    """Every place by name, turned off ones included."""
    return await service.list_places(db)


@router.post("", response_model=PlaceAdminOut, status_code=status.HTTP_201_CREATED)
async def create_place(body: PlaceIn, admin: AdminUser, db: Db) -> PlaceAdminOut:
    try:
        return await service.create_place(db, body, admin)
    except service.PlaceDuplicate:
        raise HTTPException(status.HTTP_409_CONFLICT, DUPLICATE) from None
    except service.PlaceRuleError as error:
        raise unprocessable(error) from None


@router.put("/{place_id}", response_model=PlaceAdminOut)
async def update_place(place_id: int, body: PlaceIn, admin: AdminUser, db: Db) -> PlaceAdminOut:
    try:
        return await service.update_place(db, place_id, body, admin)
    except service.PlaceNotFound:
        raise NOT_FOUND from None
    except service.PlaceDuplicate:
        raise HTTPException(status.HTTP_409_CONFLICT, DUPLICATE) from None
    except service.PlaceRuleError as error:
        raise unprocessable(error) from None


@router.patch("/{place_id}/active", response_model=PlaceAdminOut)
async def set_place_active(
    place_id: int, body: PlaceActiveIn, admin: AdminUser, db: Db
) -> PlaceAdminOut:
    """A turned off place stops showing on task pages; tasks keep their link."""
    try:
        return await service.set_active(db, place_id, body.is_active, admin)
    except service.PlaceNotFound:
        raise NOT_FOUND from None
