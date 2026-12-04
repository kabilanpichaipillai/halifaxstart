"""#112 (A5): the admin report queue. Students file reports from the task page
(api/v1/problem_reports.py); admins work through them here. A row never names the reporter."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.core.db import get_db
from app.schemas.reports import ReportActionIn, ReportQueueRow, ReportStatus
from app.services import problem_reports as service

Db = Annotated[AsyncSession, Depends(get_db)]

router = APIRouter(prefix="/admin/reports", tags=["admin"])


@router.get("", response_model=list[ReportQueueRow])
async def list_reports(
    admin: AdminUser, db: Db, status: ReportStatus = "open"
) -> list[ReportQueueRow]:
    """One tab of the queue (open, resolved or dismissed), newest first."""
    return await service.list_reports(db, status)


@router.patch("/{report_id}", response_model=ReportQueueRow)
async def handle_report(
    report_id: int, body: ReportActionIn, admin: AdminUser, db: Db
) -> ReportQueueRow:
    """Resolve, dismiss or hide (deactivate the task); 409 when already handled."""
    try:
        return await service.handle_report(db, admin, report_id, body.action)
    except service.ReportNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found") from None
    except service.ReportAlreadyHandled:
        raise HTTPException(status.HTTP_409_CONFLICT, "This report was already handled") from None
