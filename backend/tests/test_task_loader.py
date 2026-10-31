from datetime import date
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Place, Task
from app.seed.loader import (
    DependencyCycleError,
    SeedError,
    load_all,
    load_schools,
    load_tasks,
    read_seed,
)


def task_row(slug: str, **fields: Any) -> dict[str, Any]:
    """The smallest valid seed row; `fields` override or add to it."""
    row: dict[str, Any] = {
        "slug": slug,
        "title": slug.replace("-", " ").title(),
        "short_description": f"About {slug}.",
        "category": "settling_in",
        "priority_group": "do_soon",
        "deadline_type": "none",
        "schools": [],
        "depends_on": [],
    }
    return row | fields


@pytest.fixture
async def schools(db: AsyncSession) -> None:
    await load_schools(db)
    await db.commit()


async def get_task(db: AsyncSession, slug: str) -> Task:
    return await db.scalar(
        select(Task)
        .where(Task.slug == slug)
        .options(selectinload(Task.schools), selectinload(Task.prerequisites))
        .execution_options(populate_existing=True)
    )


async def count_tasks(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(Task))


def school_codes(task: Task) -> set[str]:
    return {school.short_name for school in task.schools}


def prerequisite_slugs(task: Task) -> set[str]:
    return {prerequisite.slug for prerequisite in task.prerequisites}


# --- the seeded library (#16) ---


async def test_seed_loads_every_task(db: AsyncSession) -> None:
    await load_all(db)

    assert await count_tasks(db) == len(read_seed("tasks.json")) >= 15


async def test_reloading_the_seed_creates_no_duplicates(db: AsyncSession) -> None:
    await load_all(db)
    await load_all(db)

    assert await count_tasks(db) == len(read_seed("tasks.json"))


@pytest.mark.parametrize(
    ("slug", "schools"),
    [
        # #19: Dal students get the U-Pass, the other schools a bus pass.
        ("bus-pass", {"SMU", "MSVU", "NSCC"}),
        ("dal-upass", {"DAL"}),
        # No schools listed = every school.
        ("sin", set()),
    ],
)
async def test_seed_school_rules(db: AsyncSession, slug: str, schools: set[str]) -> None:
    await load_all(db)

    assert school_codes(await get_task(db, slug)) == schools


@pytest.mark.parametrize(
    ("slug", "prerequisites"),
    [
        # #20 starting dependencies (the address prerequisite on MSI was dropped, Q11).
        ("bank-account", {"sin"}),
        ("activate-gic", {"bank-account"}),
        ("bus-pass", {"student-id"}),
        ("msi", {"study-permit"}),
        ("utilities", {"find-housing"}),
        ("file-taxes", {"sin"}),
    ],
)
async def test_seed_dependencies(db: AsyncSession, slug: str, prerequisites: set[str]) -> None:
    await load_all(db)

    assert prerequisite_slugs(await get_task(db, slug)) == prerequisites


async def test_seed_sin_task_rules(db: AsyncSession) -> None:
    await load_all(db)

    sin = await get_task(db, "sin")

    # #16/#22: SIN is international-only, an application, due 14 days after arrival.
    assert sin.is_international_only is True
    assert sin.is_application is True
    assert (sin.deadline_type, sin.deadline_days_offset) == ("arrival_relative", 14)


async def test_seed_fixed_deadline(db: AsyncSession) -> None:
    await load_all(db)

    taxes = await get_task(db, "file-taxes")

    assert (taxes.deadline_type, taxes.fixed_deadline_date) == ("fixed_date", date(2027, 4, 30))


async def test_seed_content_is_unverified_until_an_admin_checks_it(db: AsyncSession) -> None:
    await load_all(db)

    unverified = await db.scalar(
        select(func.count()).select_from(Task).where(Task.last_verified_at.is_(None))
    )

    assert unverified == await count_tasks(db)


# --- the loader ---


async def test_reloading_updates_changed_fields(db: AsyncSession) -> None:
    await load_tasks(db, [task_row("sin", estimated_time_minutes=30)])
    await load_tasks(db, [task_row("sin", estimated_time_minutes=45)])

    assert (await get_task(db, "sin")).estimated_time_minutes == 45


async def test_reloading_replaces_schools_and_dependencies(db: AsyncSession, schools: None) -> None:
    rows = [task_row("sin"), task_row("bank", schools=["DAL"], depends_on=["sin"])]
    await load_tasks(db, rows)

    rows[1] = task_row("bank", schools=["SMU", "NSCC"], depends_on=[])
    await load_tasks(db, rows)

    bank = await get_task(db, "bank")
    assert school_codes(bank) == {"SMU", "NSCC"}
    assert prerequisite_slugs(bank) == set()


async def test_dependency_on_a_task_loaded_earlier_is_kept(db: AsyncSession) -> None:
    await load_tasks(db, [task_row("sin")])

    await load_tasks(db, [task_row("bank", depends_on=["sin"])])

    assert prerequisite_slugs(await get_task(db, "bank")) == {"sin"}


async def test_task_can_reference_a_place(db: AsyncSession) -> None:
    db.add(Place(slug="service-canada", name="Service Canada Centre", type="government"))
    await db.commit()

    await load_tasks(db, [task_row("sin", place="service-canada")])

    sin = await get_task(db, "sin")
    assert sin.place_id is not None


async def test_dependency_loop_is_refused_and_named(db: AsyncSession) -> None:
    rows = [
        task_row("gic", depends_on=["bank"]),
        task_row("bank", depends_on=["sin"]),
        task_row("sin", depends_on=["gic"]),
    ]

    with pytest.raises(DependencyCycleError, match="gic → bank → sin → gic"):
        await load_tasks(db, rows)

    assert await count_tasks(db) == 0


async def test_loop_through_tasks_loaded_earlier_is_refused(db: AsyncSession) -> None:
    await load_tasks(db, [task_row("sin"), task_row("bank", depends_on=["sin"])])

    with pytest.raises(DependencyCycleError):
        await load_tasks(db, [task_row("sin", depends_on=["bank"])])

    assert prerequisite_slugs(await get_task(db, "sin")) == set()


@pytest.mark.parametrize(
    ("row", "message"),
    [
        (task_row("bank", depends_on=["no-such-task"]), "no-such-task"),
        (task_row("bus-pass", schools=["XYZ"]), "XYZ"),
        (task_row("sin", place="no-such-place"), "no-such-place"),
    ],
)
async def test_unknown_references_are_refused(
    db: AsyncSession, schools: None, row: dict[str, Any], message: str
) -> None:
    with pytest.raises(SeedError, match=message):
        await load_tasks(db, [row])

    assert await count_tasks(db) == 0
