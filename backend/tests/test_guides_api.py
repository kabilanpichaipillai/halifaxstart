"""#23/#24 guide endpoints (contract at the top of frontend/src/api/httpGuideApi.js):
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
ONLINE = {"study-permit": "yes", "method": "online"}
IN_PERSON = {"study-permit": "yes", "method": "in_person"}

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
        "method",
        "documents",
        "apply",
        "confirm",
    ]
    assert guide["progress"] == {"step": "about", "answers": {}, "status": "not_started"}


async def test_steps_keep_the_names_the_guide_page_reads(
    student: AsyncClient, db: AsyncSession
) -> None:
    guide = await get_guide(student, db)

    assert step(guide, "confirm")["finish"] is True
    assert step(guide, "about")["finish"] is False
    assert step(guide, "about")["source"]["last_verified_at"]
    apply = step(guide, "apply")
    assert apply["variesBy"] == "method"
    assert apply["variants"]["in_person"]["showsPlace"] is True
    assert apply["variants"]["online"]["link"]["url"].startswith("https://")


async def test_a_checklist_step_lets_the_student_continue_unless_it_requires_every_tick(
    student: AsyncClient, db: AsyncSession
) -> None:
    # #23: "tick all to continue" is per guide; the SIN guide keeps its documents as a reminder.
    assert step(await get_guide(student, db), "documents")["requireAll"] is False

    rows = copy.deepcopy(read_seed("guides.json"))
    sin = next(row for row in rows if row["slug"] == "sin")
    next(s for s in sin["steps"] if s["id"] == "documents")["requireAll"] = True
    await load_guides(db, rows)
    await db.commit()

    assert step(await get_guide(student, db), "documents")["requireAll"] is True


async def test_the_documents_step_is_the_tasks_own_list_with_wording_per_method(
    student: AsyncClient, db: AsyncSession
) -> None:
    documents = step(await get_guide(student, db), "documents")

    assert documents["items"] == "task_documents"
    assert any("5 MB" in line for line in documents["variants"]["online"]["body"])
    assert not any("5 MB" in line for line in documents["variants"]["in_person"]["body"])


async def test_the_no_permit_pause_links_the_permit_task_and_the_permit_conditions(
    student: AsyncClient, db: AsyncSession
) -> None:
    pause = option(await get_guide(student, db), "study-permit", "no")["pause"]

    assert pause["task"] == {
        "id": await task_id(db, "study-permit"),
        "title": "Check your study permit",
    }
    # #108: the guide has one link for every school, so it points at IRCC, not one school's office.
    assert pause["link"] == {
        "label": "Check your study permit conditions",
        "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/while-you-study/study-permit-conditions.html",
    }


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
    response = await save(student, db, "documents", ONLINE)

    expected = {"step": "documents", "answers": ONLINE, "status": "in_progress"}
    assert response.status_code == 200, response.text
    assert response.json() == expected
    assert (await get_guide(student, db))["progress"] == expected


async def test_switching_from_online_to_in_person_keeps_the_permit_answer(
    student: AsyncClient, db: AsyncSession
) -> None:
    await save(student, db, "apply", ONLINE)

    response = await save(student, db, "documents", IN_PERSON)

    assert response.status_code == 200, response.text
    assert (await get_guide(student, db))["progress"]["answers"] == IN_PERSON


async def test_no_study_permit_pauses_the_guide_on_that_question(
    student: AsyncClient, db: AsyncSession
) -> None:
    response = await save(student, db, "study-permit", NO_PERMIT)

    assert response.json() == {"step": "study-permit", "answers": NO_PERMIT, "status": "paused"}


@pytest.mark.parametrize("later_step", ["method", "documents", "apply", "confirm"])
async def test_no_study_permit_can_never_save_a_later_step(
    student: AsyncClient, db: AsyncSession, later_step: str
) -> None:
    answers = {**NO_PERMIT, "method": "online"}

    assert (await save(student, db, later_step, answers)).status_code == 409


@pytest.mark.parametrize(("later_step", "answers"), [("method", {}), ("documents", HAS_PERMIT)])
async def test_a_step_past_an_unanswered_question_is_refused(
    student: AsyncClient, db: AsyncSession, later_step: str, answers: dict[str, str]
) -> None:
    assert (await save(student, db, later_step, answers)).status_code == 409


@pytest.mark.parametrize(
    "answers",
    [
        {"study-permit": "maybe"},
        {"method": "by_mail"},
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
    await save(student, db, "documents", ONLINE)

    student.cookies.clear()
    await sign_up(student, email="second@dal.ca")
    await verify(student, token_from(outbox.messages[-1]))
    await log_in(student, email="second@dal.ca")
    await complete_onboarding(student, "DAL", international=True)

    assert (await get_guide(student, db))["progress"]["status"] == "not_started"


# --- POST /checklist/tasks/{id}/guide/finish ---


@pytest.mark.parametrize("answers", [ONLINE, IN_PERSON], ids=["online", "in person"])
async def test_finishing_marks_sin_applied_and_unlocks_what_waits_on_it(
    student: AsyncClient, db: AsyncSession, answers: dict[str, str]
) -> None:
    await save(student, db, "confirm", answers)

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


async def test_a_guide_on_a_task_that_is_not_an_application_finishes_it_as_done(
    student: AsyncClient, db: AsyncSession
) -> None:
    # #23: "Finishing marks the task Applied (or Done, per guide)". Only applications can be
    # Applied (#22), so a guide on any other task finishes it as Done.
    rows = copy.deepcopy(read_seed("guides.json"))
    next(row for row in rows if row["slug"] == "sin")["task"] = "phone-plan"
    await load_guides(db, rows)
    await db.commit()
    url = await guide_url(db, "phone-plan")
    await student.put(url, json={"step": "confirm", "answers": ONLINE})

    response = await student.post(f"{url}/finish")

    assert response.status_code == 200, response.text
    assert response.json()["status"] == "done"
    task_page = (await student.get(f"{TASKS}/{await task_id(db, 'phone-plan')}")).json()
    assert task_page["status"] == "done"


@pytest.mark.parametrize(
    ("saved_step", "answers"),
    [
        (None, {}),
        ("method", HAS_PERMIT),
        # The client: opening the guide or getting half-way never changes the status.
        ("documents", ONLINE),
        ("apply", IN_PERSON),
    ],
    ids=["not started", "no method", "on the documents", "on the application step"],
)
async def test_will_not_finish_before_the_confirmation_screen(
    student: AsyncClient, db: AsyncSession, saved_step: str | None, answers: dict[str, str]
) -> None:
    if saved_step:
        await save(student, db, saved_step, answers)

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
    await save(student, db, "apply", ONLINE)
    rows = copy.deepcopy(read_seed("guides.json"))
    rows[0]["steps"] = [s for s in rows[0]["steps"] if s["id"] != "apply"]
    await load_guides(db, rows)
    await db.commit()

    progress = (await get_guide(student, db))["progress"]

    assert progress == {"step": "about", "answers": {}, "status": "not_started"}
