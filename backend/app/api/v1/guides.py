from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.background_email import Mailer
from app.api.deps import VerifiedUser
from app.api.next_step import email_next_step
from app.api.v1.errors import checklist_http_errors
from app.core.db import get_db
from app.schemas.checklist import StatusResult
from app.schemas.guides import GuideOut, GuideProgress, GuideProgressIn
from app.services import guides as service

# #23 guided applications, under the task they belong to.
router = APIRouter(prefix="/checklist/tasks/{task_id}/guide", tags=["guides"])

Db = Annotated[AsyncSession, Depends(get_db)]


@router.get("", response_model=GuideOut)
async def get_guide(task_id: int, user: VerifiedUser, db: Db) -> GuideOut:
    """The guide and the student's progress; 404 when the task has none or doesn't apply."""
    return await checklist_http_errors(service.get_guide(db, user, task_id))


@router.put("", response_model=GuideProgress)
async def save_progress(
    task_id: int, body: GuideProgressIn, user: VerifiedUser, db: Db
) -> GuideProgress:
    """Saves the step and answers; 422 for an answer the guide doesn't offer, 409 for a step the
    answers don't reach (e.g. no study permit, #24)."""
    return await checklist_http_errors(
        service.save_progress(db, user, task_id, body.step, body.answers)
    )


@router.post("/finish", response_model=StatusResult)
async def finish_guide(task_id: int, user: VerifiedUser, db: Db, mailer: Mailer) -> StatusResult:
    """#24: marks the task Applied and lists what unlocked; 409 until the guide can finish.
    What unlocked also gets the next-step email (#61)."""
    result = await checklist_http_errors(service.finish_guide(db, user, task_id))
    return await email_next_step(db, user, result, mailer)
