from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class UserDocumentTick(Base):
    """A document a student has ticked on a task's "documents to bring" list (#18).

    One row per ticked document; unticking deletes it. The visit pack (#55) shows the same ticks.
    """

    __tablename__ = "user_document_ticks"
    __table_args__ = (UniqueConstraint("user_id", "task_id", "document_name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    # Matched against Task.required_documents by name, so a renamed document starts unticked.
    document_name: Mapped[str] = mapped_column(String(255))
    ticked_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
