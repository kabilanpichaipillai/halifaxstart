from datetime import date, datetime

from sqlalchemy import JSON, Column, Date, DateTime, ForeignKey, String, Table, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base
from app.models.schools import School

# #16: the schools a task applies to; no rows = every school.
task_schools = Table(
    "task_schools",
    Base.metadata,
    Column("task_id", ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
    Column("school_id", ForeignKey("schools.id", ondelete="CASCADE"), primary_key=True),
)

# #20: task_id can't be finished before depends_on_task_id. Must stay a DAG (task_graph.find_cycle).
task_dependencies = Table(
    "task_dependencies",
    Base.metadata,
    Column("task_id", ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
    Column("depends_on_task_id", ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
)


class Task(Base):
    """One item of the shared task library (#16). Per-student progress lives elsewhere."""

    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Short stable code name; the natural key for seed loading and links.
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    title: Mapped[str] = mapped_column(String(255))
    short_description: Mapped[str] = mapped_column(String(255))
    # Headings, lists and links allowed (Markdown).
    full_description: Mapped[str | None] = mapped_column(Text)
    # settling_in | legal_immigration | finance | health | transit | housing | ...
    category: Mapped[str] = mapped_column(String(30))
    # do_now | do_soon | explore | later: the usual group, before deadline promotion (#17).
    priority_group: Mapped[str] = mapped_column(String(10))
    estimated_time_minutes: Mapped[int | None]
    is_international_only: Mapped[bool] = mapped_column(default=False)
    # Application tasks also allow the "Applied" status (#21), which unlocks dependants (#20).
    is_application: Mapped[bool] = mapped_column(default=False)
    place_id: Mapped[int | None] = mapped_column(ForeignKey("places.id"))
    # arrival_relative (arrival + deadline_days_offset) | fixed_date | none (#22).
    deadline_type: Mapped[str] = mapped_column(String(20), default="none")
    deadline_days_offset: Mapped[int | None]
    fixed_deadline_date: Mapped[date | None] = mapped_column(Date)
    # ["Passport", ...] (up to 15) and [{"label": ..., "url": ...}] (up to 6).
    required_documents: Mapped[list[str]] = mapped_column(JSON, default=list)
    official_links: Mapped[list[dict[str, str]]] = mapped_column(JSON, default=list)
    source_url: Mapped[str | None] = mapped_column(String(500))
    # Null until an admin has checked the content (seeded tasks start unverified).
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    is_active: Mapped[bool] = mapped_column(default=True)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    schools: Mapped[list[School]] = relationship(secondary=task_schools)
    prerequisites: Mapped[list["Task"]] = relationship(
        secondary=task_dependencies,
        primaryjoin=id == task_dependencies.c.task_id,
        secondaryjoin=id == task_dependencies.c.depends_on_task_id,
    )

    def __repr__(self) -> str:  # keeps assertion failures readable
        return f"Task({self.slug!r})"
