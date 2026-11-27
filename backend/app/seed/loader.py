import json
from collections.abc import Collection
from datetime import date
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

# from app.models import Base, Consulate, EmergencyContact
from app.models import (
    Base,
    Consulate,
    EmergencyContact,
    GuidedApplication,
    GuideStep,
    Place,
    School,
    Task,
)
from app.services.task_graph import find_cycle

DATA_DIR = Path(__file__).parent / "data"

# Seed-row keys that name other rows instead of being Task columns.
TASK_LINK_FIELDS = ("schools", "depends_on", "place")

# #23 guide step types (TechSpec: info | question | checklist | link_out).
GUIDE_STEP_TYPES = {"info", "question", "checklist", "link_out"}


class SeedError(ValueError):
    """Seed content that can't be loaded as it stands; nothing is written."""


class DependencyCycleError(SeedError):
    """#20: the dependencies would form a loop, e.g. gic → bank → sin → gic."""

    def __init__(self, cycle: list[str]) -> None:
        self.cycle = cycle
        super().__init__("Dependency loop: " + " → ".join(cycle))


def read_seed(name: str) -> list[dict[str, Any]]:
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


async def upsert(db: AsyncSession, model: type[Base], key: str, rows: list[dict[str, Any]]) -> int:
    """Insert or update each row by its natural key, so running a seed twice changes nothing.

    Done through the ORM rather than MariaDB's ON DUPLICATE KEY UPDATE so the same loader runs
    against the SQLite test database. Rows are never deleted; deactivate them instead.
    """
    if not rows:
        return 0
    column = getattr(model, key)
    result = await db.execute(select(model).where(column.in_([row[key] for row in rows])))
    existing = {getattr(obj, key): obj for obj in result.scalars()}
    for row in rows:
        obj = existing.get(row[key])
        if obj is None:
            db.add(model(**row))
        else:
            for field, value in row.items():
                setattr(obj, field, value)
    return len(rows)


async def load_schools(db: AsyncSession) -> int:
    """#113: the schools students pick in onboarding. Matched on short_name."""
    return await upsert(db, School, "short_name", read_seed("schools.json"))


async def load_emergency_contacts(db: AsyncSession) -> int:
    """#63: Halifax-wide numbers (no `school`) and campus rows keyed by school short name.

    Only campus numbers corroborated by the team are seeded, unverified until an admin checks
    them (A10); the other schools' rows wait for the content owner (Q13). A row an admin has
    saved is left alone, since the API reseeds on every start (SEED_ON_START).
    """
    schools = {school.short_name: school.id for school in await db.scalars(select(School))}
    admin_saved = set(
        await db.scalars(
            select(EmergencyContact.slug).where(EmergencyContact.updated_at.is_not(None))
        )
    )
    rows = []
    for row in read_seed("emergency_contacts.json"):
        if row["slug"] in admin_saved:
            continue
        code = row.pop("school", None)
        if code is not None and code not in schools:
            raise SeedError(f"{row['slug']} names unknown school {code}")
        rows.append(row | {"school_id": schools.get(code)})
    return await upsert(db, EmergencyContact, "slug", rows)


async def load_consulates(db: AsyncSession) -> int:
    """#64: every country with an embassy or high commission in Canada (122 records).

    The 15 home countries Group 6 named get the office that serves Nova Scotia (e.g. the U.S.
    Consulate General in Halifax); the rest get their mission in Ottawa. Countries covered from
    Washington or New York have no office here and are left out.
    No placeholder details are seeded, because wrong consulate details are worse than the
    Government of Canada directory link the client shows when there is no record. So a mission
    the directory lists without a phone number or website (and Iran and Syria, closed since
    2012) is left out too. Details come from Global Affairs Canada's Foreign Representatives
    directory and each mission's own site (16 Nov 2026); last_verified_at stays null until an
    admin checks them.
    A row an admin has saved (A4) is left alone, since the API reseeds on every start
    (SEED_ON_START) and would otherwise undo their edit.
    """
    admin_saved = set(
        await db.scalars(select(Consulate.country_code).where(Consulate.updated_at.is_not(None)))
    )
    seed = read_seed("consulates.json")
    rows = [row for row in seed if row["country_code"] not in admin_saved]
    return await upsert(db, Consulate, "country_code", rows)


async def load_places(db: AsyncSession) -> int:
    """Offices tasks point to (Q10). Empty until addresses and hours are verified (Q13)."""
    # Rows an admin has saved are theirs now: the seed must not undo the edit.
    edited = set(await db.scalars(select(Place.slug).where(Place.updated_at.is_not(None))))
    rows = [row for row in read_seed("places.json") if row["slug"] not in edited]
    return await upsert(db, Place, "slug", rows)


async def load_tasks(db: AsyncSession, rows: list[dict[str, Any]] | None = None) -> int:
    """#107: insert or update library tasks by slug, with their schools and dependencies.

    `rows` defaults to tasks.json. Each row is a Task's columns plus `schools` (short names; empty
    = every school), `depends_on` (slugs of tasks loaded now or earlier) and `place` (a place
    slug). Every reference is checked and the whole dependency graph (earlier tasks included)
    must stay a DAG before anything is written, so a bad file changes nothing.
    """
    rows = read_seed("tasks.json") if rows is None else rows
    if not rows:
        return 0
    tasks = await _tasks_by_slug(db)
    schools = {school.short_name: school for school in await db.scalars(select(School))}
    places = {place.slug: place for place in await db.scalars(select(Place))}
    _check_task_rows(rows, tasks, schools, places)

    for row in rows:
        task = tasks.get(row["slug"])
        if task is None:
            task = tasks[row["slug"]] = Task()
            db.add(task)
        for field, value in _task_columns(row).items():
            setattr(task, field, value)
        task.schools = [schools[code] for code in row.get("schools", [])]
        task.place_id = places[row["place"]].id if row.get("place") else None
    # Second pass, so a task may depend on one that appears later in the file.
    for row in rows:
        tasks[row["slug"]].prerequisites = [tasks[slug] for slug in row.get("depends_on", [])]
    await db.flush()
    return len(rows)


async def _tasks_by_slug(db: AsyncSession) -> dict[str, Task]:
    result = await db.scalars(
        select(Task).options(selectinload(Task.schools), selectinload(Task.prerequisites))
    )
    return {task.slug: task for task in result}


def _check_task_rows(
    rows: list[dict[str, Any]],
    tasks: dict[str, Task],
    schools: dict[str, School],
    places: dict[str, Place],
) -> None:
    graph = {slug: [p.slug for p in task.prerequisites] for slug, task in tasks.items()}
    graph |= {row["slug"]: list(row.get("depends_on", [])) for row in rows}
    for row in rows:
        slug = row["slug"]
        _require_known(slug, "depends on unknown task", row.get("depends_on", []), graph)
        _require_known(slug, "names unknown school", row.get("schools", []), schools)
        place = [row["place"]] if row.get("place") else []
        _require_known(slug, "names unknown place", place, places)
    cycle = find_cycle(graph)
    if cycle:
        raise DependencyCycleError(cycle)


def _require_known(slug: str, problem: str, names: list[str], known: Collection[str]) -> None:
    """Every task, school or place a seed row names must exist."""
    for name in names:
        if name not in known:
            raise SeedError(f"{slug} {problem} {name}")


def _task_columns(row: dict[str, Any]) -> dict[str, Any]:
    columns = {key: value for key, value in row.items() if key not in TASK_LINK_FIELDS}
    if isinstance(columns.get("fixed_deadline_date"), str):
        columns["fixed_deadline_date"] = date.fromisoformat(columns["fixed_deadline_date"])
    return columns


async def load_guides(db: AsyncSession, rows: list[dict[str, Any]] | None = None) -> int:
    """#23/#24: insert or update guides by slug, and their steps by step id.

    `rows` defaults to guides.json. Each row names its task by slug (`task`) and lists its
    `steps` in order; each step is an `id`, a `type` and the content the guide page shows. Steps
    missing from the file are deleted. Every reference is checked first, so a bad file changes
    nothing. Load after tasks.
    """
    rows = read_seed("guides.json") if rows is None else rows
    tasks = await _tasks_by_slug(db)
    for row in rows:
        _check_guide_row(row, tasks)

    result = await db.scalars(
        select(GuidedApplication).options(selectinload(GuidedApplication.steps))
    )
    guides = {guide.slug: guide for guide in result}
    for row in rows:
        guide = guides.get(row["slug"])
        if guide is None:
            guide = GuidedApplication(slug=row["slug"], steps=[])
            db.add(guide)
        for field in ("title", "back_label", "finished_message", "finished_title"):
            setattr(guide, field, row[field])
        guide.finished_body = row.get("finished_body", [])
        guide.task_id = tasks[row["task"]].id
        guide.steps = _guide_steps(guide, row["steps"])
    await db.flush()
    return len(rows)


def _check_guide_row(row: dict[str, Any], tasks: dict[str, Task]) -> None:
    slug = row["slug"]
    if row["task"] not in tasks:
        raise SeedError(f"guide {slug} names unknown task {row['task']}")
    steps = row["steps"]
    ids = [step["id"] for step in steps]
    if not ids or len(ids) != len(set(ids)):
        raise SeedError(f"guide {slug} needs steps with different ids")
    # The questions before each step, the only ones its content may depend on.
    earlier: dict[str, dict[str, Any]] = {}
    for index, step in enumerate(steps):
        where = f"guide {slug} step {step['id']}"
        _check_step(where, step, ids, tasks)
        if step.get("finish") and index != len(steps) - 1:
            raise SeedError(f"{where} finishes the guide but is not the last step")
        _check_variants(where, step, earlier)
        if step["type"] == "question":
            earlier[step["id"]] = step


def _check_step(where: str, step: dict[str, Any], ids: list[str], tasks: dict[str, Task]) -> None:
    if step["type"] not in GUIDE_STEP_TYPES:
        raise SeedError(f"{where} has unknown type {step['type']}")
    if "requireAll" in step and (
        step["type"] != "checklist" or not isinstance(step["requireAll"], bool)
    ):
        # #23: only a checklist can ask for every tick before Next.
        raise SeedError(f"{where} has requireAll, which needs a checklist and true or false")
    options = step.get("options") or []
    if step["type"] == "question" and len(options) < 2:
        # Fixed choices only, never a text box (CLAUDE.md §8).
        raise SeedError(f"{where} needs at least two choices")
    for option in options:
        if option.get("goTo") and option["goTo"] not in ids:
            raise SeedError(f"{where} goes to unknown step {option['goTo']}")
        pause_task = (option.get("pause") or {}).get("task")
        if pause_task and pause_task not in tasks:
            raise SeedError(f"{where} links unknown task {pause_task}")


def _check_variants(where: str, step: dict[str, Any], earlier: dict[str, dict[str, Any]]) -> None:
    """#24: a step that changes with an earlier answer (online or in person) needs one variant
    for each choice that carries on, so every student sees content meant for them."""
    if "variesBy" not in step:
        return
    question = earlier.get(step["variesBy"])
    if question is None:
        raise SeedError(f"{where} varies by {step['variesBy']}, not an earlier question")
    choices = {o["value"] for o in question["options"] if not o.get("pause")}
    if set(step.get("variants") or {}) != choices:
        raise SeedError(f"{where} needs one variant for each of {sorted(choices)}")


def _guide_steps(guide: GuidedApplication, rows: list[dict[str, Any]]) -> list[GuideStep]:
    """The guide's steps in file order, reusing the rows it already has by step id."""
    existing = {step.step_key: step for step in guide.steps}
    steps = []
    for number, row in enumerate(rows, start=1):
        step = existing.get(row["id"]) or GuideStep(step_key=row["id"])
        step.step_number = number
        step.step_type = row["type"]
        step.content_payload = {k: v for k, v in row.items() if k not in ("id", "type")}
        steps.append(step)
    return steps


async def load_all(db: AsyncSession) -> dict[str, int]:
    counts = {
        "schools": await load_schools(db),
        "emergency_contacts": await load_emergency_contacts(db),
        "consulates": await load_consulates(db),
        "places": await load_places(db),
        "tasks": await load_tasks(db),
        "guides": await load_guides(db),
    }
    await db.commit()
    return counts
