"""#118/#162 (A10): admin Emergency contacts. List, add, edit and turn on or off."""

from collections.abc import Awaitable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.api.v1.errors import unprocessable
from app.core.db import get_db
from app.schemas.emergency import (
    EmergencyContactActiveIn,
    EmergencyContactAdminOut,
    EmergencyContactIn,
    EmergencySection,
)
from app.services import admin_emergency as service
from app.services.admin_emergency import ContactNotFound, UnknownSchool

router = APIRouter(prefix="/admin/emergency-contacts", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")


async def _http_errors(call: Awaitable[T]) -> T:
    try:
        return await call
    except ContactNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Emergency contact not found") from error
    except UnknownSchool as error:
        # A plain 422: Starlette renamed the constant between versions.
        raise unprocessable(error) from error


@router.get("", response_model=list[EmergencyContactAdminOut])
async def list_contacts(
    admin: AdminUser,
    db: Db,
    section: EmergencySection | None = None,
    school_id: int | None = None,
) -> list[EmergencyContactAdminOut]:
    """Every number, turned off ones included, in the page's section order."""
    return await service.list_contacts(db, section=section, school_id=school_id)


@router.post("", response_model=EmergencyContactAdminOut, status_code=status.HTTP_201_CREATED)
async def create_contact(
    body: EmergencyContactIn, admin: AdminUser, db: Db
) -> EmergencyContactAdminOut:
    return await _http_errors(service.create_contact(db, admin, body))


@router.put("/{contact_id}", response_model=EmergencyContactAdminOut)
async def update_contact(
    contact_id: int, body: EmergencyContactIn, admin: AdminUser, db: Db
) -> EmergencyContactAdminOut:
    return await _http_errors(service.update_contact(db, admin, contact_id, body))


@router.patch("/{contact_id}/active", response_model=EmergencyContactAdminOut)
async def set_contact_active(
    contact_id: int, body: EmergencyContactActiveIn, admin: AdminUser, db: Db
) -> EmergencyContactAdminOut:
    """Turned off numbers leave the student page at once (AC4)."""
    return await _http_errors(service.set_contact_active(db, admin, contact_id, body.is_active))
