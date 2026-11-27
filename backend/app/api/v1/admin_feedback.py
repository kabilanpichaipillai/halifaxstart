from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.core.db import get_db
from app.schemas.admin_feedback import FeedbackRanking, TaskFeedbackDetail
from app.services import admin_feedback as service

# #49 (A6): admins only (401 signed out, 403 for a student). Read-only.
router = APIRouter(prefix="/admin/feedback", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]


@router.get("", response_model=FeedbackRanking)
async def feedback_ranking(admin: AdminUser, db: Db) -> FeedbackRanking:
    """Tasks worst first by % helpful; under 3 responses in `not_enough_data`."""
    return await service.feedback_ranking(db)


@router.get("/tasks/{task_id}", response_model=TaskFeedbackDetail)
async def task_feedback(task_id: int, admin: AdminUser, db: Db) -> TaskFeedbackDetail:
    """One task's totals and its anonymous comments, newest first; 404 for an unknown task."""
    try:
        return await service.task_feedback_detail(db, task_id)
    except service.FeedbackTaskNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found") from None
