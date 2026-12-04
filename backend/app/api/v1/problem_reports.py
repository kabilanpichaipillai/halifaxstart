"""#111: Report a problem from a library task's page. The admin queue is api/v1/admin_reports.py."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.api.v1.errors import checklist_http_errors
from app.core.db import get_db
from app.schemas.reports import ProblemReportIn, ProblemReportOut
from app.services import problem_reports as service

Db = Annotated[AsyncSession, Depends(get_db)]

# Library tasks only: personal tasks have no report route (#48).
router = APIRouter(prefix="/checklist/tasks", tags=["checklist"])


@router.post(
    "/{task_id}/report",
    response_model=ProblemReportOut,
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_200_OK: {"description": "The student's open report on this task was updated"}
    },
)
async def report_problem(
    task_id: int, body: ProblemReportIn, user: VerifiedUser, db: Db, response: Response
) -> ProblemReportOut:
    """#111: 201 for a new report, 200 when it updates the student's open one."""
    report, created = await checklist_http_errors(service.report_problem(db, user, task_id, body))
    if not created:
        response.status_code = status.HTTP_200_OK
    return report
