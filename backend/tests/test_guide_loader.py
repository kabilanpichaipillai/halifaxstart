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

DIGITAL_COPIES = "digital copy of each document to upload, under 5 MB each"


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
        ("method", "question"),
        ("documents", "checklist"),
        ("apply", "link_out"),
        ("confirm", "info"),
    ]


async def test_the_documents_and_the_application_step_follow_the_method(
    db: AsyncSession,
) -> None:
    steps = {s.step_key: s.content_payload for s in (await sin_guide(db)).steps}
    method = [o["value"] for o in steps["method"]["options"]]

    assert method == ["online", "in_person"]
    for key in ("documents", "apply"):
        assert steps[key]["variesBy"] == "method", key
        assert set(steps[key]["variants"]) == set(method), key
    # The SIN task's own documents either way, so ticks stay shared with the task page.
    assert steps["documents"]["items"] == "task_documents"
    assert steps["apply"]["variants"]["online"]["link"]["url"].startswith("https://")
    assert steps["apply"]["variants"]["in_person"]["showsPlace"] is True


@pytest.mark.parametrize(("method", "expected"), [("online", True), ("in_person", False)])
async def test_only_online_applicants_are_told_about_digital_copies(
    db: AsyncSession, method: str, expected: bool
) -> None:
    documents = next(s for s in (await sin_guide(db)).steps if s.step_key == "documents")
    body = " ".join(documents.content_payload["variants"][method]["body"])

    assert (DIGITAL_COPIES in body) is expected


async def test_the_last_screen_finishes_the_guide(db: AsyncSession) -> None:
    last = (await sin_guide(db)).steps[-1]

    assert last.content_payload["finish"] is True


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
    steps[:] = [step for step in steps if step["id"] != "confirm"]

    await load_guides(db, rows)
    await db.commit()

    guide = await sin_guide(db)
    assert guide.steps[0].content_payload["title"] == "What a SIN is"
    assert "confirm" not in [s.step_key for s in guide.steps]
    assert len(guide.steps) == 5


async def test_a_checklist_step_can_require_every_document_ticked(db: AsyncSession) -> None:
    rows = seed_rows()
    _step(sin_row(rows), "documents")["requireAll"] = True

    await load_guides(db, rows)
    await db.commit()

    documents = next(s for s in (await sin_guide(db)).steps if s.step_key == "documents")
    assert documents.content_payload["requireAll"] is True


def _step(row: dict[str, Any], step_id: str) -> dict[str, Any]:
    return next(s for s in row["steps"] if s["id"] == step_id)


def _bad_go_to(row: dict[str, Any]) -> None:
    _step(row, "study-permit")["options"][0]["goTo"] = "not-a-step"


def _varies_by_a_step_that_is_not_a_question(row: dict[str, Any]) -> None:
    _step(row, "apply")["variesBy"] = "about"


def _varies_by_a_later_question(row: dict[str, Any]) -> None:
    _step(row, "study-permit")["variesBy"] = "method"
    _step(row, "study-permit")["variants"] = {"online": {}, "in_person": {}}


def _variant_for_a_choice_the_question_does_not_offer(row: dict[str, Any]) -> None:
    _step(row, "apply")["variants"]["by_mail"] = {"title": "Apply by mail"}


def _no_variant_for_one_of_the_choices(row: dict[str, Any]) -> None:
    del _step(row, "documents")["variants"]["in_person"]


def _finish_before_the_last_step(row: dict[str, Any]) -> None:
    _step(row, "about")["finish"] = True


def _require_all_on_a_step_that_is_not_a_checklist(row: dict[str, Any]) -> None:
    _step(row, "about")["requireAll"] = True


def _require_all_that_is_not_true_or_false(row: dict[str, Any]) -> None:
    _step(row, "documents")["requireAll"] = "yes"


def _bad_pause_task(row: dict[str, Any]) -> None:
    question = next(s for s in row["steps"] if s["id"] == "study-permit")
    question["options"][1]["pause"]["task"] = "not-a-task"


def _bad_task(row: dict[str, Any]) -> None:
    row["task"] = "not-a-task"


def _duplicate_step(row: dict[str, Any]) -> None:
    row["steps"].append(copy.deepcopy(row["steps"][0]))


def _unknown_step_type(row: dict[str, Any]) -> None:
    _step(row, "about")["type"] = "video"


def _question_without_choices(row: dict[str, Any]) -> None:
    next(s for s in row["steps"] if s["type"] == "question")["options"] = []


@pytest.mark.parametrize(
    "spoil",
    [
        _bad_go_to,
        _bad_pause_task,
        _bad_task,
        _duplicate_step,
        _question_without_choices,
        _unknown_step_type,
        _varies_by_a_step_that_is_not_a_question,
        _varies_by_a_later_question,
        _variant_for_a_choice_the_question_does_not_offer,
        _no_variant_for_one_of_the_choices,
        _finish_before_the_last_step,
        _require_all_on_a_step_that_is_not_a_checklist,
        _require_all_that_is_not_true_or_false,
    ],
)
async def test_bad_guide_content_is_refused_and_nothing_changes(db: AsyncSession, spoil) -> None:
    rows = seed_rows()
    spoil(sin_row(rows))

    with pytest.raises(SeedError):
        await load_guides(db, rows)
    await db.rollback()

    assert len((await sin_guide(db)).steps) == 6
