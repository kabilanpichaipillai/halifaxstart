"""#23/#24 guide endpoints (contract at the top of frontend/src/api/mockGuideApi.js):
GET/PUT /checklist/tasks/{id}/guide and POST /checklist/tasks/{id}/guide/finish."""

import copy
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Task
from app.seed.loader import load_all, load_guides, read_seed
from tests.conftest import Outbox
from tests.helpers import complete_onboarding, log_in, sign_up, token_from, verify

TASKS = "/api/v1/checklist/tasks"
HAS_PERMIT = {"study-permit": "yes"}
NO_PERMIT = {"study-permit": "no"}
SUBMITTED = {"study-permit": "yes", "submitted": "yes"}

GUIDE_FIELDS = {
    "task_id",
    "title",
    "back_label",
    "finished_message",
    "finished_title",
    "finished_body",
    "steps",
    "progress",
}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient) -> AsyncClient:
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


async def task_id(db: AsyncSession, slug: str) -> int:
    return await db.scalar(select(Task.id).where(Task.slug == slug))


async def guide_url(db: AsyncSession, slug: str = "sin") -> str:
    return f"{TASKS}/{await task_id(db, slug)}/guide"


async def get_guide(client: AsyncClient, db: AsyncSession) -> dict[str, Any]:
    response = await client.get(await guide_url(db))
    assert response.status_code == 200, response.text
    return response.json()


async def save(client: AsyncClient, db: AsyncSession, step: str, answers: Any) -> Response:
    return await client.put(await guide_url(db), json={"step": step, "answers": answers})


async def finish(client: AsyncClient, db: AsyncSession) -> Response:
    return await client.post(f"{await guide_url(db)}/finish")


def step(guide: dict[str, Any], step_id: str) -> dict[str, Any]:
    return next(s for s in guide["steps"] if s["id"] == step_id)


def option(guide: dict[str, Any], step_id: str, value: str) -> dict[str, Any]:
    return next(o for o in step(guide, step_id)["options"] if o["value"] == value)


# --- GET /checklist/tasks/{id}/guide ---


async def test_opens_the_sin_guide_on_its_first_step(
    student: AsyncClient, db: AsyncSession
) -> None:
    guide = await get_guide(student, db)

    assert set(guide) == GUIDE_FIELDS
    assert guide["task_id"] == await task_id(db, "sin")
    assert [s["id"] for s in guide["steps"]] == [
        "about",
        "study-permit",
        "documents",
        "at-the-office",
        "apply",
        "submitted",
    ]
    assert guide["progress"] == {"step": "about", "answers": {}, "status": "not_started"}


async def test_steps_keep_the_names_the_guide_page_reads(
    student: AsyncClient, db: AsyncSession
) -> None:
    guide = await get_guide(student, db)

    assert option(guide, "submitted", "no")["goTo"] == "apply"
    assert option(guide, "submitted", "yes")["finish"] is True
    assert step(guide, "at-the-office")["showsPlace"] is True
    assert step(guide, "documents")["items"] == "task_documents"
    assert step(guide, "apply")["link"]["url"].startswith("https://")
    assert step(guide, "about")["source"]["last_verified_at"]


async def test_the_no_permit_pause_links_the_permit_task_and_the_international_office(
    student: AsyncClient, db: AsyncSession
) -> None:
    pause = option(await get_guide(student, db), "study-permit", "no")["pause"]

    assert pause["task"] == {
        "id": await task_id(db, "study-permit"),
        "title": "Check your study permit",
    }
    assert pause["link"]["label"] == "Contact your international student office"


async def test_a_task_without_a_guide_is_a_404(student: AsyncClient, db: AsyncSession) -> None:
    response = await student.get(await guide_url(db, "phone-plan"))

    assert response.status_code == 404


async def test_a_task_that_does_not_exist_is_a_404(student: AsyncClient) -> None:
    assert (await student.get(f"{TASKS}/999/guide")).status_code == 404


async def test_a_guide_for_a_task_not_on_the_students_checklist_is_a_404(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    # SIN is international-only (#19).
    await complete_onboarding(signed_in, "SMU", international=False)

    assert (await signed_in.get(await guide_url(db))).status_code == 404


async def test_needs_onboarding_first(signed_in: AsyncClient, db: AsyncSession) -> None:
    assert (await signed_in.get(await guide_url(db))).status_code == 409


async def test_needs_sign_in(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.get(await guide_url(db))).status_code == 401


# --- PUT /checklist/tasks/{id}/guide ---


async def test_saves_the_step_and_answers_so_the_guide_resumes_there(
    student: AsyncClient, db: AsyncSession
) -> None:
    response = await save(student, db, "documents", HAS_PERMIT)

    expected = {"step": "documents", "answers": HAS_PERMIT, "status": "in_progress"}
    assert response.status_code == 200, response.text
    assert response.json() == expected
    assert (await get_guide(student, db))["progress"] == expected


async def test_no_study_permit_pauses_the_guide_on_that_question(
    student: AsyncClient, db: AsyncSession
) -> None:
    response = await save(student, db, "study-permit", NO_PERMIT)

    assert response.json() == {"step": "study-permit", "answers": NO_PERMIT, "status": "paused"}


@pytest.mark.parametrize("later_step", ["documents", "at-the-office", "apply", "submitted"])
async def test_no_study_permit_can_never_save_a_later_step(
    student: AsyncClient, db: AsyncSession, later_step: str
) -> None:
    assert (await save(student, db, later_step, NO_PERMIT)).status_code == 409


async def test_a_step_past_an_unanswered_question_is_refused(
    student: AsyncClient, db: AsyncSession
) -> None:
    assert (await save(student, db, "documents", {})).status_code == 409


@pytest.mark.parametrize(
    "answers",
    [
        {"study-permit": "maybe"},
        {"about": "yes"},
        # CLAUDE.md §8: never accept or store a SIN number.
        {"sin_number": "123456789"},
        {"study-permit": 123456789},
        "123456789",
    ],
)
async def test_only_the_guides_own_choices_are_accepted(
    student: AsyncClient, db: AsyncSession, answers: Any
) -> None:
    assert (await save(student, db, "about", answers)).status_code == 422


async def test_progress_is_each_students_own(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await save(student, db, "documents", HAS_PERMIT)

    student.cookies.clear()
    await sign_up(student, email="second@dal.ca")
    await verify(student, token_from(outbox.messages[-1]))
    await log_in(student, email="second@dal.ca")
    await complete_onboarding(student, "DAL", international=True)

    assert (await get_guide(student, db))["progress"]["status"] == "not_started"


# --- POST /checklist/tasks/{id}/guide/finish ---


async def test_finishing_marks_sin_applied_and_unlocks_what_waits_on_it(
    student: AsyncClient, db: AsyncSession
) -> None:
    await save(student, db, "submitted", SUBMITTED)

    response = await finish(student, db)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "applied"
    assert {task["id"] for task in body["unlocked"]} == {
        await task_id(db, "bank-account"),
        await task_id(db, "file-taxes"),
    }
    task_page = (await student.get(f"{TASKS}/{await task_id(db, 'sin')}")).json()
    assert task_page["status"] == "applied"
    assert (await get_guide(student, db))["progress"]["status"] == "completed"


@pytest.mark.parametrize(
    "answers",
    [{}, HAS_PERMIT, {"study-permit": "yes", "submitted": "no"}],
)
async def test_will_not_finish_before_the_application_is_submitted(
    student: AsyncClient, db: AsyncSession, answers: dict[str, str]
) -> None:
    if answers:
        await save(student, db, "study-permit", answers)

    assert (await finish(student, db)).status_code == 409
    task_page = (await student.get(f"{TASKS}/{await task_id(db, 'sin')}")).json()
    assert task_page["status"] == "not_started"


async def test_will_not_finish_without_a_study_permit(
    student: AsyncClient, db: AsyncSession
) -> None:
    await save(student, db, "study-permit", NO_PERMIT)

    assert (await finish(student, db)).status_code == 409


# --- content changes ---


async def test_saved_progress_on_a_step_removed_from_the_guide_starts_over(
    student: AsyncClient, db: AsyncSession
) -> None:
    await save(student, db, "at-the-office", HAS_PERMIT)
    rows = copy.deepcopy(read_seed("guides.json"))
    rows[0]["steps"] = [s for s in rows[0]["steps"] if s["id"] != "at-the-office"]
    await load_guides(db, rows)
    await db.commit()

    progress = (await get_guide(student, db))["progress"]

    assert progress == {"step": "about", "answers": {}, "status": "not_started"}
