from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.api.v1.errors import checklist_http_errors
from app.core.db import get_db
from app.schemas.checklist import DocumentTick, DocumentTicksOut, TaskDetail
from app.schemas.places import VisitPack
from app.services import task_page as service

# Same /checklist prefix as the checklist routes, kept in its own module so the two can change
# independently.
router = APIRouter(prefix="/checklist", tags=["checklist"])

Db = Annotated[AsyncSession, Depends(get_db)]


@router.get("/tasks/{task_id}", response_model=TaskDetail)
async def get_task(task_id: int, user: VerifiedUser, db: Db) -> TaskDetail:
    """#18: the task page; 404 when the task doesn't apply to the student (#19)."""
    return await checklist_http_errors(service.get_task_detail(db, user, task_id))


@router.patch("/tasks/{task_id}/documents", response_model=DocumentTicksOut)
async def set_document_tick(
    task_id: int, body: DocumentTick, user: VerifiedUser, db: Db
) -> DocumentTicksOut:
    """#18/#55: tick or untick a document to bring; 422 for one not on the task's list."""
    return await checklist_http_errors(
        service.set_document_tick(db, user, task_id, body.document, body.ticked)
    )


@router.get("/tasks/{task_id}/visit-pack", response_model=VisitPack)
async def get_visit_pack(task_id: int, user: VerifiedUser, db: Db) -> VisitPack:
    """#55: everything for one office visit; 404 when the task doesn't apply or has no office."""
    return await checklist_http_errors(service.get_visit_pack(db, user, task_id))
