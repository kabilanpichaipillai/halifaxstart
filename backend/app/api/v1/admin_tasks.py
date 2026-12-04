"""#121: admin Tasks endpoints. List, view, create, edit, turn on or off and mark verified."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.api.v1.errors import unprocessable
from app.core.db import get_db
from app.schemas.admin_tasks import (
    CATEGORY_MAX_LENGTH,
    SEARCH_MAX_LENGTH,
    TaskActiveIn,
    TaskAdminOut,
    TaskCreate,
    TaskIn,
)
from app.services import admin_tasks as service

router = APIRouter(prefix="/admin/tasks", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]

NOT_FOUND = HTTPException(status.HTTP_404_NOT_FOUND, "Task not found")


@router.get("", response_model=list[TaskAdminOut])
async def list_all_tasks(
    admin: AdminUser,
    db: Db,
    q: Annotated[str | None, Query(max_length=SEARCH_MAX_LENGTH)] = None,
    category: Annotated[str | None, Query(max_length=CATEGORY_MAX_LENGTH)] = None,
    active: bool | None = None,
) -> list[TaskAdminOut]:
    """Every library task, active or not. Filter by search text, category or active."""
    return await service.list_tasks(db, q, category, active)


@router.get("/{task_id}", response_model=TaskAdminOut)
async def get_task(task_id: int, admin: AdminUser, db: Db) -> TaskAdminOut:
    try:
        return await service.get_task(db, task_id)
    except service.TaskNotFound:
        raise NOT_FOUND from None


@router.post("", response_model=TaskAdminOut, status_code=status.HTTP_201_CREATED)
async def create_task(body: TaskCreate, admin: AdminUser, db: Db) -> TaskAdminOut:
    try:
        return await service.create_task(db, body, admin)
    except service.SlugTaken:
        raise HTTPException(status.HTTP_409_CONFLICT, "That slug is already used") from None
    except service.TaskRuleError as exc:
        raise unprocessable(exc) from None


@router.put("/{task_id}", response_model=TaskAdminOut)
async def update_task(task_id: int, body: TaskIn, admin: AdminUser, db: Db) -> TaskAdminOut:
    try:
        return await service.update_task(db, task_id, body, admin)
    except service.TaskNotFound:
        raise NOT_FOUND from None
    except service.TaskRuleError as exc:
        raise unprocessable(exc) from None


@router.patch("/{task_id}/active", response_model=TaskAdminOut)
async def set_task_active(
    task_id: int, body: TaskActiveIn, admin: AdminUser, db: Db
) -> TaskAdminOut:
    try:
        return await service.set_active(db, task_id, body.is_active, admin)
    except service.TaskNotFound:
        raise NOT_FOUND from None


@router.post("/{task_id}/verify", response_model=TaskAdminOut)
async def verify_task(task_id: int, admin: AdminUser, db: Db) -> TaskAdminOut:
    """The admin has checked the content: stamps last_verified_at."""
    try:
        return await service.mark_verified(db, task_id, admin)
    except service.TaskNotFound:
        raise NOT_FOUND from None
