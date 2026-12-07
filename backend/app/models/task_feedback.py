from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

# #59: the comment box's limit.
COMMENT_MAX_LENGTH = 500


class TaskFeedback(Base):
    """A student's "Was this helpful?" answer on a library task (#59).

    One row per student per task; answering again replaces it. Personal tasks have none (they
    are not in `tasks`). The admin ranking (A6, #49) shows comments without who wrote them.
    """

    __tablename__ = "task_feedback"
    __table_args__ = (UniqueConstraint("user_id", "task_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    is_helpful: Mapped[bool]
    comment: Mapped[str | None] = mapped_column(String(COMMENT_MAX_LENGTH))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )
