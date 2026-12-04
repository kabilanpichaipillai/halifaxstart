"""#48 "Report a problem": students report a library task (#111); admins triage the queue (#112)."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.clock import utcnow
from app.models import ProblemReport, Task, User
from app.schemas.checklist import TaskRef
from app.schemas.reports import (
    ProblemReportIn,
    ProblemReportOut,
    ReportAction,
    ReportQueueRow,
    ReportStatus,
)
from app.services.assistant import contains_sin
from app.services.checklist import StatusNotAllowed, TaskNotFound, load_student_checklist

# What each admin action does to the report: (new status, action_taken).
OUTCOMES: dict[ReportAction, tuple[ReportStatus, str]] = {
    "resolve": ("resolved", "resolved"),
    "dismiss": ("dismissed", "dismissed"),
    # Hide = take the task away from students, which settles the report.
    "hide": ("resolved", "hidden"),
}


class ReportNotFound(Exception):
    pass


class ReportAlreadyHandled(Exception):
    """Only open reports can be resolved, dismissed or hidden."""


def _student_out(report: ProblemReport) -> ProblemReportOut:
    return ProblemReportOut(
        id=report.id, reason=report.reason, comment=report.comment, status=report.status
    )


async def report_problem(
    db: AsyncSession, user: User, task_id: int, body: ProblemReportIn
) -> tuple[ProblemReportOut, bool]:
    """Files a report, or updates the student's open one on this task. Returns (report, created)."""
    checklist = await load_student_checklist(db, user)
    if task_id not in checklist.visible_ids:
        raise TaskNotFound
    # CLAUDE.md §8: never store a SIN.
    if body.comment and contains_sin(body.comment):
        raise StatusNotAllowed("Please don't include a Social Insurance Number")
    theirs = (ProblemReport.user_id == user.id) & (ProblemReport.task_id == task_id)
    report = await db.scalar(select(ProblemReport).where(theirs, ProblemReport.status == "open"))
    created = report is None
    if report is None:
        report = ProblemReport(user_id=user.id, task_id=task_id, status="open")
        db.add(report)
    report.reason = body.reason
    report.comment = body.comment
    await db.commit()
    return _student_out(report), created


_ITS_TASK = Task.id == ProblemReport.task_id
_NEWEST_FIRST = (ProblemReport.created_at.desc(), ProblemReport.id.desc())


async def list_reports(db: AsyncSession, status: ReportStatus) -> list[ReportQueueRow]:
    """One tab of the queue, newest first."""
    handler = aliased(User)
    query = select(ProblemReport, Task.title, handler.email).join(Task, _ITS_TASK)
    query = query.outerjoin(handler, handler.id == ProblemReport.handled_by)
    rows = await db.execute(query.where(ProblemReport.status == status).order_by(*_NEWEST_FIRST))
    return [_queue_row(report, title, email) for report, title, email in rows]


def _queue_row(report: ProblemReport, title: str, handler_email: str | None) -> ReportQueueRow:
    return ReportQueueRow(
        id=report.id,
        task=TaskRef(id=report.task_id, title=title),
        reason=report.reason,
        comment=report.comment,
        status=report.status,
        created_at=report.created_at,
        updated_at=report.updated_at,
        action_taken=report.action_taken,
        handled_by_email=handler_email,
        resolved_at=report.resolved_at,
    )


async def handle_report(
    db: AsyncSession, admin: User, report_id: int, action: ReportAction
) -> ReportQueueRow:
    """Resolve, dismiss or hide an open report, recording who and when."""
    report = await db.get(ProblemReport, report_id)
    if report is None:
        raise ReportNotFound
    if report.status != "open":
        raise ReportAlreadyHandled
    task = await db.get(Task, report.task_id)
    if action == "hide":
        task.is_active = False
        task.updated_by = admin.id
    report.status, report.action_taken = OUTCOMES[action]
    report.handled_by = admin.id
    report.resolved_at = utcnow()
    await db.commit()
    await db.refresh(report)
    return _queue_row(report, task.title, admin.email)
