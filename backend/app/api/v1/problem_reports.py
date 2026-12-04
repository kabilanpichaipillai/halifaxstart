from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser, VerifiedUser
from app.api.v1.errors import checklist_http_errors
from app.core.db import get_db
from app.schemas.reports import (
    ProblemReportIn,
    ProblemReportOut,
    ReportActionIn,
    ReportQueueRow,
    ReportStatus,
)
from app.services import problem_reports as service

Db = Annotated[AsyncSession, Depends(get_db)]

# Library tasks only: personal tasks have no report route (#48).
router = APIRouter(prefix="/checklist/tasks", tags=["checklist"])
admin_router = APIRouter(prefix="/admin/reports", tags=["admin"])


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


@admin_router.get("", response_model=list[ReportQueueRow])
async def list_reports(
    admin: AdminUser, db: Db, status: ReportStatus = "open"
) -> list[ReportQueueRow]:
    """#112 (A5): one tab of the queue (open, resolved or dismissed), newest first."""
    return await service.list_reports(db, status)


@admin_router.patch("/{report_id}", response_model=ReportQueueRow)
async def handle_report(
    report_id: int, body: ReportActionIn, admin: AdminUser, db: Db
) -> ReportQueueRow:
    """#112: resolve, dismiss or hide (deactivate the task); 409 when already handled."""
    try:
        return await service.handle_report(db, admin, report_id, body.action)
    except service.ReportNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found") from None
    except service.ReportAlreadyHandled:
        raise HTTPException(status.HTTP_409_CONFLICT, "This report was already handled") from None
