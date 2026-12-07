"""#56 (A2): admin Places endpoints. List, add, edit and turn on or off."""

from collections.abc import Awaitable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.api.v1.errors import unprocessable
from app.core.db import get_db
from app.schemas.admin_places import PlaceActiveIn, PlaceAdminOut, PlaceIn
from app.services import admin_places as service

router = APIRouter(prefix="/admin/places", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")
DUPLICATE = "A place with that name and address already exists"


async def _http_errors(call: Awaitable[T]) -> T:
    """Each place error as one answer, whichever route raised it (#176)."""
    try:
        return await call
    except service.PlaceNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Place not found") from None
    except service.PlaceDuplicate:
        raise HTTPException(status.HTTP_409_CONFLICT, DUPLICATE) from None
    except service.PlaceRuleError as error:
        raise unprocessable(error) from None


@router.get("", response_model=list[PlaceAdminOut])
async def list_places(admin: AdminUser, db: Db) -> list[PlaceAdminOut]:
    """Every place by name, turned off ones included."""
    return await service.list_places(db)


@router.post("", response_model=PlaceAdminOut, status_code=status.HTTP_201_CREATED)
async def create_place(body: PlaceIn, admin: AdminUser, db: Db) -> PlaceAdminOut:
    return await _http_errors(service.create_place(db, body, admin))


@router.put("/{place_id}", response_model=PlaceAdminOut)
async def update_place(place_id: int, body: PlaceIn, admin: AdminUser, db: Db) -> PlaceAdminOut:
    return await _http_errors(service.update_place(db, place_id, body, admin))


@router.patch("/{place_id}/active", response_model=PlaceAdminOut)
async def set_place_active(
    place_id: int, body: PlaceActiveIn, admin: AdminUser, db: Db
) -> PlaceAdminOut:
    """A turned off place stops showing on task pages; tasks keep their link."""
    return await _http_errors(service.set_active(db, place_id, body.is_active, admin))
