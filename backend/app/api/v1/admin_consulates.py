"""#64 (A4): admin Consulates endpoints. List, add, edit and turn on or off."""

from collections.abc import Awaitable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.core.db import get_db
from app.schemas.admin_consulates import (
    ConsulateActiveIn,
    ConsulateAdminOut,
    ConsulateCreate,
    ConsulateIn,
)
from app.services import admin_consulates as service

router = APIRouter(prefix="/admin/consulates", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")


async def _http_errors(call: Awaitable[T]) -> T:
    """Each consulate error as one answer, whichever route raised it (#176)."""
    try:
        return await call
    except service.ConsulateNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Consulate not found") from None
    except service.CountryTaken:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "That country already has a consulate"
        ) from None


@router.get("", response_model=list[ConsulateAdminOut])
async def list_consulates(admin: AdminUser, db: Db) -> list[ConsulateAdminOut]:
    """Every consulate by country name, turned off ones included."""
    return await service.list_consulates(db)


@router.post("", response_model=ConsulateAdminOut, status_code=status.HTTP_201_CREATED)
async def create_consulate(body: ConsulateCreate, admin: AdminUser, db: Db) -> ConsulateAdminOut:
    return await _http_errors(service.create_consulate(db, body, admin))


@router.put("/{consulate_id}", response_model=ConsulateAdminOut)
async def update_consulate(
    consulate_id: int, body: ConsulateIn, admin: AdminUser, db: Db
) -> ConsulateAdminOut:
    return await _http_errors(service.update_consulate(db, consulate_id, body, admin))


@router.patch("/{consulate_id}/active", response_model=ConsulateAdminOut)
async def set_consulate_active(
    consulate_id: int, body: ConsulateActiveIn, admin: AdminUser, db: Db
) -> ConsulateAdminOut:
    """A turned off consulate leaves the student page at once (AC4)."""
    return await _http_errors(service.set_active(db, consulate_id, body.is_active, admin))
