"""#110 (A9): admin guide step editor. List, read, create, edit and turn guides on or off."""

from collections.abc import Awaitable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.api.v1.errors import unprocessable
from app.core.db import get_db
from app.schemas.admin_guides import (
    GuideActiveIn,
    GuideAdminOut,
    GuideAdminRow,
    GuideCreate,
    GuideIn,
)
from app.services import admin_guides as service
from app.services.guide_content import GuideContentError

router = APIRouter(prefix="/admin/guides", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")


async def _http_errors(call: Awaitable[T]) -> T:
    """Each guide error as one answer, whichever route raised it (#176)."""
    try:
        return await call
    except service.AdminGuideNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Guide not found") from None
    except service.GuideTaskNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found") from None
    except service.TaskHasGuide:
        raise HTTPException(status.HTTP_409_CONFLICT, "That task already has a guide") from None
    except GuideContentError as error:
        # The rule that failed names the step, so the editor can say what to fix.
        raise unprocessable(error) from None


@router.get("", response_model=list[GuideAdminRow])
async def list_guides(admin: AdminUser, db: Db) -> list[GuideAdminRow]:
    """Every guide by title, turned-off ones included."""
    return await service.list_guides(db)


@router.get("/{guide_id}", response_model=GuideAdminOut)
async def get_guide(guide_id: int, admin: AdminUser, db: Db) -> GuideAdminOut:
    return await _http_errors(service.get_guide(db, guide_id))


@router.post("", response_model=GuideAdminOut, status_code=status.HTTP_201_CREATED)
async def create_guide(body: GuideCreate, admin: AdminUser, db: Db) -> GuideAdminOut:
    return await _http_errors(service.create_guide(db, body))


@router.put("/{guide_id}", response_model=GuideAdminOut)
async def update_guide(guide_id: int, body: GuideIn, admin: AdminUser, db: Db) -> GuideAdminOut:
    """Replaces the guide's wording and steps (order, types, branching) and bumps its version."""
    return await _http_errors(service.update_guide(db, guide_id, body))


@router.patch("/{guide_id}/active", response_model=GuideAdminOut)
async def set_guide_active(
    guide_id: int, body: GuideActiveIn, admin: AdminUser, db: Db
) -> GuideAdminOut:
    return await _http_errors(service.set_active(db, guide_id, body.is_active))
