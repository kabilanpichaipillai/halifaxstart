from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.api.v1.errors import checklist_http_errors
from app.core.db import get_db
from app.schemas.feedback import TaskFeedbackIn, TaskFeedbackOut
from app.services import task_feedback as service

# Library tasks only: personal tasks have no feedback route (#59).
router = APIRouter(prefix="/checklist/tasks", tags=["checklist"])

Db = Annotated[AsyncSession, Depends(get_db)]


@router.get("/{task_id}/feedback", response_model=TaskFeedbackOut)
async def get_feedback(task_id: int, user: VerifiedUser, db: Db) -> TaskFeedbackOut:
    """#59: the student's answer, both fields null before they have answered."""
    return await checklist_http_errors(service.get_feedback(db, user, task_id))


@router.put("/{task_id}/feedback", response_model=TaskFeedbackOut)
async def save_feedback(
    task_id: int, body: TaskFeedbackIn, user: VerifiedUser, db: Db
) -> TaskFeedbackOut:
    """#59: save or replace the answer; 422 for a missing thumb, a long comment or a SIN."""
    return await checklist_http_errors(service.save_feedback(db, user, task_id, body))
