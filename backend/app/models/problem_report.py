from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

# #111: the report form's comment limit.
REPORT_COMMENT_MAX_LENGTH = 1000


class ProblemReport(Base):
    """A student's "Report a problem" on a library task (#48/#111), triaged in A5 (#112).

    A student has at most one *open* report per task: reporting again updates it. Once an admin
    resolves or dismisses it, a new report starts a new row. The queue never shows the reporter.
    """

    __tablename__ = "problem_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    # wrong_information | scam | spam | harassment | other
    reason: Mapped[str] = mapped_column(String(30))
    comment: Mapped[str | None] = mapped_column(String(REPORT_COMMENT_MAX_LENGTH))
    # open | resolved | dismissed
    status: Mapped[str] = mapped_column(String(20), default="open", index=True)
    # What the admin did: resolved | dismissed | hidden (Hide = resolved + task deactivated).
    action_taken: Mapped[str | None] = mapped_column(String(20))
    handled_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )
