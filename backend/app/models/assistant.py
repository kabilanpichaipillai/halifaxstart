from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class Conversation(Base):
    """One Ask conversation (#57, #170). A student's current conversation is their newest one;
    "New conversation" adds a row and keeps the old ones."""

    __tablename__ = "conversations"
    # "Newest conversation of this student" is looked up on every visit to the Ask page.
    __table_args__ = (Index("ix_conversations_user_id_id", "user_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    messages: Mapped[list["Message"]] = relationship(
        order_by="Message.id", cascade="all, delete-orphan", passive_deletes=True
    )


class Message(Base):
    """A question (role "student") or an answer (role "assistant") in a conversation.

    sources: [{"type": "task" | "place", "id": int, "label": str}], the tasks and places an
    answer was based on; always [] for questions. Never holds a SIN (the service refuses those).
    """

    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(20))
    content: Mapped[str] = mapped_column(Text)
    sources: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class AssistantDailyUsage(Base):
    """How many questions a student asked on one Halifax day (#52), for the daily limit.

    One row per student per day, so the limit starts again at midnight without a reset job.
    """

    __tablename__ = "assistant_daily_usage"
    __table_args__ = (UniqueConstraint("user_id", "usage_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    usage_date: Mapped[date] = mapped_column(Date)
    question_count: Mapped[int] = mapped_column(default=0)
