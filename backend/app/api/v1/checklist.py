from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.background_email import Mailer
from app.api.deps import VerifiedUser
from app.api.next_step import email_next_step
from app.api.v1.errors import checklist_http_errors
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
_http_errors = checklist_http_errors


@router.get(
    "",
    response_model=ChecklistOut,
    responses={status.HTTP_409_CONFLICT: {"description": "Onboarding"}},
)
async def get_checklist(user: VerifiedUser, db: Db) -> ChecklistOut:
    """#17: the student's tasks with due dates (#22), locks (#20) and statuses (#21)."""
    return await _http_errors(service.get_checklist(db, user))


@router.patch("/tasks/{task_id}", response_model=StatusResult)
async def update_task_status(
    task_id: int, body: StatusUpdate, user: VerifiedUser, db: Db, mailer: Mailer
) -> StatusResult:
    """#21: set a library task's status; `unlocked` lists tasks it just unlocked (#61), which
    also get one next-step email when the student's switch is on."""
    result = await _http_errors(service.update_task_status(db, user, task_id, body.status))
    return await email_next_step(db, user, result, mailer)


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
