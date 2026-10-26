from collections.abc import Awaitable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.core.db import get_db
from app.schemas.checklist import (
    ChecklistItem,
    ChecklistOut,
    PersonalTaskCreate,
    PersonalTaskOut,
    PersonalTaskUpdate,
    StatusResult,
    StatusUpdate,
)
from app.services import checklist as service

router = APIRouter(prefix="/checklist", tags=["checklist"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")


async def _http_errors(call: Awaitable[T]) -> T:
    """Maps the service's domain errors to the status codes in httpChecklistApi.js."""
    try:
        return await call
    except service.OnboardingIncomplete as error:
        raise HTTPException(status.HTTP_409_CONFLICT, "Finish onboarding first") from error
    except service.TaskNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found") from error
    except service.StatusNotAllowed as error:
        # A plain 422: Starlette renamed the constant between versions.
        raise HTTPException(422, str(error)) from error


@router.get("", response_model=ChecklistOut, responses={409: {"description": "Onboarding"}})
async def get_checklist(user: VerifiedUser, db: Db) -> ChecklistOut:
    """#17: the student's tasks with due dates (#22), locks (#20) and statuses (#21)."""
    return await _http_errors(service.get_checklist(db, user))


@router.patch("/tasks/{task_id}", response_model=StatusResult)
async def update_task_status(
    task_id: int, body: StatusUpdate, user: VerifiedUser, db: Db
) -> StatusResult:
    """#21: set a library task's status; `unlocked` lists tasks it just unlocked (#61)."""
    return await _http_errors(service.update_task_status(db, user, task_id, body.status))


@router.post("/personal-tasks", response_model=ChecklistItem, status_code=status.HTTP_201_CREATED)
async def add_personal_task(body: PersonalTaskCreate, user: VerifiedUser, db: Db) -> ChecklistItem:
    """#21: a private task only its owner ever sees."""
    return await service.add_personal_task(db, user, body)


@router.get("/personal-tasks/{task_id}", response_model=PersonalTaskOut)
async def get_personal_task(task_id: int, user: VerifiedUser, db: Db) -> PersonalTaskOut:
    return await _http_errors(service.get_personal_task(db, user, task_id))


@router.patch("/personal-tasks/{task_id}", response_model=StatusResult)
async def update_personal_task_status(
    task_id: int, body: StatusUpdate, user: VerifiedUser, db: Db
) -> StatusResult:
    return await _http_errors(service.update_personal_task_status(db, user, task_id, body.status))


@router.put("/personal-tasks/{task_id}", response_model=PersonalTaskOut)
async def update_personal_task(
    task_id: int, body: PersonalTaskUpdate, user: VerifiedUser, db: Db
) -> PersonalTaskOut:
    """#21: edit title, due date and notes; 404 for a task that isn't the student's."""
    return await _http_errors(service.update_personal_task(db, user, task_id, body))


@router.delete("/personal-tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_personal_task(task_id: int, user: VerifiedUser, db: Db) -> None:
    """#21: delete for good; 404 for a task that isn't the student's."""
    await _http_errors(service.delete_personal_task(db, user, task_id))
