"""#160: admin Schools endpoints. List, create, update and turn on or off."""

from collections.abc import Awaitable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.core.db import get_db
from app.schemas.schools import SchoolActiveIn, SchoolAdminOut, SchoolIn
from app.services import admin_schools as service

router = APIRouter(prefix="/admin/schools", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")


async def _http_errors(call: Awaitable[T]) -> T:
    try:
        return await call
    except service.SchoolNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "School not found") from None
    except service.ShortNameTaken:
        raise HTTPException(status.HTTP_409_CONFLICT, "That short name is already used") from None


@router.get("", response_model=list[SchoolAdminOut])
async def list_all_schools(admin: AdminUser, db: Db) -> list[SchoolAdminOut]:
    """Every school, active or not, with who last changed it."""
    return await service.list_schools(db)


@router.post("", response_model=SchoolAdminOut, status_code=status.HTTP_201_CREATED)
async def create_school(body: SchoolIn, admin: AdminUser, db: Db) -> SchoolAdminOut:
    return await _http_errors(service.create_school(db, body, admin))


@router.put("/{school_id}", response_model=SchoolAdminOut)
async def update_school(school_id: int, body: SchoolIn, admin: AdminUser, db: Db) -> SchoolAdminOut:
    return await _http_errors(service.update_school(db, school_id, body, admin))


@router.patch("/{school_id}/active", response_model=SchoolAdminOut)
async def set_school_active(
    school_id: int, body: SchoolActiveIn, admin: AdminUser, db: Db
) -> SchoolAdminOut:
    return await _http_errors(service.set_school_active(db, school_id, body.is_active, admin))
