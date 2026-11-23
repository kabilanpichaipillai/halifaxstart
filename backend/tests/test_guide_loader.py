"""#23/#24 seeded guides: guides.json loads by slug, stays idempotent and refuses bad content."""

import copy
from datetime import date
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import GuidedApplication, GuideStep, Task
from app.seed.loader import SeedError, load_all, load_guides, read_seed


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


async def sin_guide(db: AsyncSession) -> GuidedApplication:
    db.expire_all()
    return await db.scalar(
        select(GuidedApplication)
        .where(GuidedApplication.slug == "sin")
        .options(selectinload(GuidedApplication.steps))
    )


def seed_rows() -> list[dict[str, Any]]:
    return copy.deepcopy(read_seed("guides.json"))


def sin_row(rows: list[dict[str, Any]]) -> dict[str, Any]:
    return next(row for row in rows if row["slug"] == "sin")


async def test_the_sin_guide_belongs_to_the_sin_task(db: AsyncSession) -> None:
    guide = await sin_guide(db)
    sin_task = await db.scalar(select(Task).where(Task.slug == "sin"))

    assert guide.task_id == sin_task.id
    assert guide.is_active


async def test_the_sin_guide_has_its_six_steps_in_order(db: AsyncSession) -> None:
    guide = await sin_guide(db)

    assert [(s.step_key, s.step_type) for s in guide.steps] == [
        ("about", "info"),
        ("study-permit", "question"),
        ("documents", "checklist"),
        ("at-the-office", "info"),
        ("apply", "link_out"),
        ("submitted", "question"),
    ]


async def test_every_step_records_a_source_and_a_verified_date(db: AsyncSession) -> None:
    for step in (await sin_guide(db)).steps:
        source = step.content_payload["source"]
        assert source["url"].startswith("https://"), step.step_key
        date.fromisoformat(source["last_verified_at"])


async def test_questions_only_offer_fixed_choices(db: AsyncSession) -> None:
    questions = [s for s in (await sin_guide(db)).steps if s.step_type == "question"]

    assert questions
    for step in questions:
        assert len(step.content_payload["options"]) > 1, step.step_key


async def test_loading_twice_changes_nothing(db: AsyncSession) -> None:
    await load_all(db)

    assert await db.scalar(select(func.count()).select_from(GuidedApplication)) == 1
    assert await db.scalar(select(func.count()).select_from(GuideStep)) == 6


async def test_reloading_updates_steps_and_drops_the_ones_removed_from_the_file(
    db: AsyncSession,
) -> None:
    rows = seed_rows()
    steps = sin_row(rows)["steps"]
    steps[0]["title"] = "What a SIN is"
    steps[:] = [step for step in steps if step["id"] != "at-the-office"]

    await load_guides(db, rows)
    await db.commit()

    guide = await sin_guide(db)
    assert guide.steps[0].content_payload["title"] == "What a SIN is"
    assert "at-the-office" not in [s.step_key for s in guide.steps]
    assert len(guide.steps) == 5


def _bad_go_to(row: dict[str, Any]) -> None:
    question = next(s for s in row["steps"] if s["id"] == "submitted")
    question["options"][1]["goTo"] = "not-a-step"


def _bad_pause_task(row: dict[str, Any]) -> None:
    question = next(s for s in row["steps"] if s["id"] == "study-permit")
    question["options"][1]["pause"]["task"] = "not-a-task"


def _bad_task(row: dict[str, Any]) -> None:
    row["task"] = "not-a-task"


def _duplicate_step(row: dict[str, Any]) -> None:
    row["steps"].append(copy.deepcopy(row["steps"][0]))


def _question_without_choices(row: dict[str, Any]) -> None:
    next(s for s in row["steps"] if s["type"] == "question")["options"] = []


@pytest.mark.parametrize(
    "spoil", [_bad_go_to, _bad_pause_task, _bad_task, _duplicate_step, _question_without_choices]
)
async def test_bad_guide_content_is_refused_and_nothing_changes(db: AsyncSession, spoil) -> None:
    rows = seed_rows()
    spoil(sin_row(rows))

    with pytest.raises(SeedError):
        await load_guides(db, rows)
    await db.rollback()

    assert len((await sin_guide(db)).steps) == 6
