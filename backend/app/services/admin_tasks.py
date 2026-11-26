"""#121: the admin side of the task library. List, create, edit, turn on or off, mark verified.

Only library tasks are read or written here. Students' progress and their personal tasks live in
student_task_states and are never touched, so an admin cannot see them (#123).
"""

import re

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.clock import utcnow
from app.models import Place, School, Task, User
from app.models.task import task_dependencies
from app.schemas.admin_tasks import OfficialLink, TaskAdminOut, TaskCreate, TaskIn
from app.services.task_graph import find_cycle

SLUG_MAX = 100


class TaskNotFound(Exception):
    """No library task with that id (404)."""


class SlugTaken(Exception):
    """Another task already uses the slug (409)."""


class TaskRuleError(ValueError):
    """The content breaks a rule, e.g. an unknown school or a dependency loop (422)."""


def slugify(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[: SLUG_MAX - 5].strip("-")


async def free_slug(db: AsyncSession, base: str) -> str:
    """`base`, or `base-2`, `base-3`... the first one no task uses."""
    if not base:
        raise TaskRuleError("The title needs letters or numbers to make a slug from")
    taken = set(await db.scalars(select(Task.slug).where(Task.slug.like(f"{base}%"))))
    slug, number = base, 1
    while slug in taken:
        number += 1
        slug = f"{base}-{number}"
    return slug


def to_out(task: Task, email: str | None) -> TaskAdminOut:
    return TaskAdminOut(
        id=task.id,
        slug=task.slug,
        title=task.title,
        short_description=task.short_description,
        full_description=task.full_description,
        category=task.category,
        priority_group=task.priority_group,  # type: ignore[arg-type]
        estimated_time_minutes=task.estimated_time_minutes,
        is_international_only=task.is_international_only,
        is_application=task.is_application,
        place_id=task.place_id,
        deadline_type=task.deadline_type,  # type: ignore[arg-type]
        deadline_days_offset=task.deadline_days_offset,
        fixed_deadline_date=task.fixed_deadline_date,
        required_documents=list(task.required_documents or []),
        official_links=[OfficialLink(**link) for link in task.official_links or []],
        source_url=task.source_url,
        last_verified_at=task.last_verified_at,
        is_active=task.is_active,
        school_ids=sorted(school.id for school in task.schools),
        prerequisite_ids=sorted(p.id for p in task.prerequisites),
        updated_at=task.updated_at,
        updated_by_email=email,
    )


def _with_links():
    return (selectinload(Task.schools), selectinload(Task.prerequisites))


async def list_tasks(
    db: AsyncSession, q: str | None, category: str | None, active: bool | None
) -> list[TaskAdminOut]:
    """Every library task, active or not, with who last changed it."""
    query = (
        select(Task, User.email)
        .outerjoin(User, Task.updated_by == User.id)
        .options(*_with_links())
        .order_by(Task.title)
    )
    if q:
        like = f"%{q.lower()}%"
        query = query.where(
            or_(
                func.lower(Task.title).like(like),
                func.lower(Task.slug).like(like),
                func.lower(Task.short_description).like(like),
            )
        )
    if category:
        query = query.where(Task.category == category)
    if active is not None:
        query = query.where(Task.is_active.is_(active))
    return [to_out(task, email) for task, email in (await db.execute(query)).all()]


async def _load(db: AsyncSession, task_id: int) -> tuple[Task, str | None]:
    row = (
        await db.execute(
            select(Task, User.email)
            .outerjoin(User, Task.updated_by == User.id)
            .options(*_with_links())
            .where(Task.id == task_id)
        )
    ).first()
    if row is None:
        raise TaskNotFound
    return row[0], row[1]


async def get_task(db: AsyncSession, task_id: int) -> TaskAdminOut:
    task, email = await _load(db, task_id)
    return to_out(task, email)


async def _check_dependencies(db: AsyncSession, slug: str, task_id: int | None, ids: list[int]):
    """#20: the prerequisites exist and, with the new ones, the graph stays a DAG."""
    unique = set(ids)
    if task_id is not None and task_id in unique:
        raise TaskRuleError(f"Dependency loop: {slug} → {slug}")
    found = list(await db.scalars(select(Task).where(Task.id.in_(unique)))) if unique else []
    if len(found) != len(unique):
        raise TaskRuleError("A prerequisite task does not exist")

    slugs = {row.id: row.slug for row in await db.execute(select(Task.id, Task.slug))}
    graph: dict[str, list[str]] = {name: [] for name in slugs.values()}
    for task, prerequisite in await db.execute(
        select(task_dependencies.c.task_id, task_dependencies.c.depends_on_task_id)
    ):
        graph[slugs[task]].append(slugs[prerequisite])
    graph[slug] = [prerequisite.slug for prerequisite in found]
    cycle = find_cycle(graph)
    if cycle:
        raise TaskRuleError("Dependency loop: " + " → ".join(cycle))
    return found


async def _apply(db: AsyncSession, task: Task, data: TaskIn, admin: User) -> None:
    schools = []
    if data.school_ids:
        schools = list(await db.scalars(select(School).where(School.id.in_(set(data.school_ids)))))
        if len(schools) != len(set(data.school_ids)):
            raise TaskRuleError("A school does not exist")
    if data.place_id is not None:
        place = await db.get(Place, data.place_id)
        if place is None:
            raise TaskRuleError("The place does not exist")
        # A turned off place keeps the tasks already linked to it, but gets no new links.
        if not place.is_active and data.place_id != task.place_id:
            raise TaskRuleError("The place is turned off")
    prerequisites = await _check_dependencies(db, task.slug, task.id, data.prerequisite_ids)

    task.title = data.title
    task.short_description = data.short_description
    task.full_description = data.full_description
    task.category = data.category
    task.priority_group = data.priority_group
    task.estimated_time_minutes = data.estimated_time_minutes
    task.is_international_only = data.is_international_only
    task.is_application = data.is_application
    task.place_id = data.place_id
    task.deadline_type = data.deadline_type
    task.deadline_days_offset = data.deadline_days_offset
    task.fixed_deadline_date = data.fixed_deadline_date
    task.required_documents = list(data.required_documents)
    task.official_links = [link.model_dump() for link in data.official_links]
    task.source_url = data.source_url
    task.schools = schools
    task.prerequisites = prerequisites
    _stamp(task, admin)


def _stamp(task: Task, admin: User) -> None:
    """Every admin save records who changed the task and when."""
    task.updated_at = utcnow()
    task.updated_by = admin.id


async def create_task(db: AsyncSession, data: TaskCreate, admin: User) -> TaskAdminOut:
    if data.slug is None:
        slug = await free_slug(db, slugify(data.title))
    elif await db.scalar(select(Task.id).where(Task.slug == data.slug)) is not None:
        raise SlugTaken
    else:
        slug = data.slug
    task = Task(slug=slug, is_active=True, created_by=admin.id, created_at=utcnow())
    await _apply(db, task, data, admin)
    db.add(task)
    await db.flush()
    out = to_out(task, admin.email)
    await db.commit()
    return out


async def update_task(db: AsyncSession, task_id: int, data: TaskIn, admin: User) -> TaskAdminOut:
    task, _ = await _load(db, task_id)
    await _apply(db, task, data, admin)
    out = to_out(task, admin.email)
    await db.commit()
    return out


async def set_active(db: AsyncSession, task_id: int, is_active: bool, admin: User) -> TaskAdminOut:
    task, _ = await _load(db, task_id)
    task.is_active = is_active
    _stamp(task, admin)
    out = to_out(task, admin.email)
    await db.commit()
    return out


async def mark_verified(db: AsyncSession, task_id: int, admin: User) -> TaskAdminOut:
    """The admin has checked the content against its source (last_verified_at)."""
    task, _ = await _load(db, task_id)
    task.last_verified_at = utcnow()
    _stamp(task, admin)
    out = to_out(task, admin.email)
    await db.commit()
    return out
