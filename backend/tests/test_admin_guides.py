"""#110 (A9): admins create and edit guided-application steps as content, and the student guide
player uses the new content without a code change (AC5)."""

import copy
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import GuidedApplication, Task
from app.seed.loader import load_all, read_seed
from tests.helpers import complete_onboarding

URL = "/api/v1/admin/guides"
TASKS = "/api/v1/checklist/tasks"
SOURCE = {
    "label": "Service Canada",
    "url": "https://example.org/sin",
    "last_verified_at": "2026-11-01",
}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


async def task_id(db: AsyncSession, slug: str) -> int:
    return await db.scalar(select(Task.id).where(Task.slug == slug))


async def sin_guide_id(db: AsyncSession) -> int:
    return await db.scalar(select(GuidedApplication.id).where(GuidedApplication.slug == "sin"))


def seeded_sin() -> dict[str, Any]:
    """The SIN guide as the admin API takes it: guides.json's row without its natural keys."""
    row = copy.deepcopy(next(r for r in read_seed("guides.json") if r["slug"] == "sin"))
    del row["slug"], row["task"]
    return row


def two_step_guide() -> dict[str, Any]:
    """A small guide for a task that has none: an info screen, then a question that finishes."""
    return {
        "title": "Phone plan guide",
        "back_label": "Back to the phone task",
        "finished_message": "Your phone task is now marked Applied.",
        "finished_title": "You're done",
        "finished_body": [],
        "steps": [
            {
                "id": "intro",
                "type": "info",
                "title": "Pick a plan",
                "body": ["Compare."],
                "source": SOURCE,
            },
            {
                "id": "done",
                "type": "question",
                "title": "Did you sign up?",
                "options": [
                    {"value": "yes", "label": "Yes", "finish": True},
                    {"value": "no", "label": "Not yet", "pause": {"title": "Come back later"}},
                ],
                "source": SOURCE,
            },
        ],
    }


# --- who may use it ---


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", "", None),
        ("GET", "/1", None),
        ("POST", "", {"task_id": 1, **two_step_guide()}),
        ("PUT", "/1", two_step_guide()),
        ("PATCH", "/1/active", {"is_active": False}),
    ],
)
async def test_students_get_403(signed_in: AsyncClient, method: str, path: str, body: Any) -> None:
    response = await signed_in.request(method, f"{URL}{path}", json=body)

    assert response.status_code == 403


async def test_signed_out_gets_401(client: AsyncClient) -> None:
    assert (await client.get(URL)).status_code == 401


# --- list and read ---


async def test_lists_each_guide_with_its_task_and_step_count(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    response = await admin_client.get(URL)

    assert response.status_code == 200
    [sin] = response.json()
    assert sin["task"] == {"id": await task_id(db, "sin"), "title": sin["task"]["title"]}
    assert sin["title"] == "SIN guide"
    assert sin["step_count"] == 6
    assert sin["is_active"] is True
    assert sin["version"] == 1


async def test_reads_a_guide_in_the_shape_it_is_saved_in(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    response = await admin_client.get(f"{URL}/{await sin_guide_id(db)}")

    assert response.status_code == 200
    guide = response.json()
    expected = seeded_sin()
    assert [step["id"] for step in guide["steps"]] == [step["id"] for step in expected["steps"]]
    # Pause links name tasks by slug, as the admin picks them.
    permit = next(step for step in guide["steps"] if step["id"] == "study-permit")
    assert permit["options"][1]["pause"]["task"] == "study-permit"
    assert guide["steps"][2]["variesBy"] is None
    assert guide["steps"][3]["variesBy"] == "method"


async def test_an_unknown_guide_is_a_404(admin_client: AsyncClient) -> None:
    response = await admin_client.get(f"{URL}/9999")

    assert (response.status_code, response.json()["detail"]) == (404, "Guide not found")


# --- edit (AC1-AC4) ---


async def test_saving_changes_wording_order_and_steps_and_bumps_the_version(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    guide = seeded_sin()
    guide["steps"][0]["title"] = "What a SIN is"
    # Move the method question before the permit question and drop the confirmation screen.
    steps = guide["steps"]
    steps[1], steps[2] = steps[2], steps[1]
    steps[:] = [step for step in steps if step["id"] != "confirm"]
    steps[-1]["finish"] = True

    response = await admin_client.put(f"{URL}/{await sin_guide_id(db)}", json=guide)

    assert response.status_code == 200, response.text
    saved = response.json()
    assert [s["id"] for s in saved["steps"]] == [
        "about",
        "method",
        "study-permit",
        "documents",
        "apply",
    ]
    assert saved["steps"][0]["title"] == "What a SIN is"
    assert saved["version"] == 2


async def test_a_new_step_type_and_a_branch_are_saved(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    guide = seeded_sin()
    guide["steps"].insert(
        1,
        {
            "id": "check-name",
            "type": "question",
            "title": "Does your name match on every document?",
            "options": [
                {"value": "yes", "label": "Yes", "goTo": "study-permit"},
                {"value": "no", "label": "No", "pause": {"title": "Fix your documents first"}},
            ],
            "source": SOURCE,
        },
    )

    response = await admin_client.put(f"{URL}/{await sin_guide_id(db)}", json=guide)

    assert response.status_code == 200, response.text
    added = response.json()["steps"][1]
    assert added["options"][0]["goTo"] == "study-permit"


def _go_to_unknown_step(guide: dict[str, Any]) -> None:
    guide["steps"][1]["options"][0]["goTo"] = "not-a-step"


def _duplicate_step_ids(guide: dict[str, Any]) -> None:
    guide["steps"][1]["id"] = guide["steps"][0]["id"]


def _question_with_one_choice(guide: dict[str, Any]) -> None:
    guide["steps"][1]["options"] = guide["steps"][1]["options"][:1]


def _finish_before_the_end(guide: dict[str, Any]) -> None:
    guide["steps"][0]["finish"] = True


def _unknown_pause_task(guide: dict[str, Any]) -> None:
    guide["steps"][1]["options"][1]["pause"]["task"] = "not-a-task"


def _varies_by_a_later_question(guide: dict[str, Any]) -> None:
    guide["steps"][1]["variesBy"] = "method"
    guide["steps"][1]["variants"] = {"online": {}, "in_person": {}}


@pytest.mark.parametrize(
    ("spoil", "message"),
    [
        (_go_to_unknown_step, "goes to unknown step not-a-step"),
        (_duplicate_step_ids, "needs steps with different ids"),
        (_question_with_one_choice, "needs at least two choices"),
        (_finish_before_the_end, "finishes the guide but is not the last step"),
        (_unknown_pause_task, "links unknown task not-a-task"),
        (_varies_by_a_later_question, "not an earlier question"),
    ],
)
async def test_a_broken_guide_is_refused_with_the_reason_and_nothing_changes(
    admin_client: AsyncClient, db: AsyncSession, spoil, message: str
) -> None:
    guide = seeded_sin()
    spoil(guide)
    guide_id = await sin_guide_id(db)

    response = await admin_client.put(f"{URL}/{guide_id}", json=guide)

    assert response.status_code == 422
    assert message in response.json()["detail"]
    assert (await admin_client.get(f"{URL}/{guide_id}")).json()["version"] == 1


@pytest.mark.parametrize(
    "bad_step",
    [
        {"type": "text_input"},
        {"id": "Not A Slug!"},
        {"id": "x" * 51},
        {"title": ""},
        {"title": "x" * 256},
        {"unknown_field": True},
    ],
)
async def test_a_step_outside_the_allowed_shape_is_a_422(
    admin_client: AsyncClient, db: AsyncSession, bad_step: dict[str, Any]
) -> None:
    guide = seeded_sin()
    guide["steps"][0].update(bad_step)

    response = await admin_client.put(f"{URL}/{await sin_guide_id(db)}", json=guide)

    assert response.status_code == 422


async def test_a_guide_needs_at_least_one_step(admin_client: AsyncClient, db: AsyncSession) -> None:
    guide = seeded_sin()
    guide["steps"] = []

    response = await admin_client.put(f"{URL}/{await sin_guide_id(db)}", json=guide)

    assert response.status_code == 422


# --- create and turn off ---


async def test_creates_a_guide_for_a_task_without_one(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    phone = await task_id(db, "phone-plan")

    response = await admin_client.post(URL, json={"task_id": phone, **two_step_guide()})

    assert response.status_code == 201, response.text
    created = response.json()
    assert created["task"]["id"] == phone
    assert created["slug"] == "phone-plan"
    assert [s["id"] for s in created["steps"]] == ["intro", "done"]


async def test_a_task_has_one_guide_at_most(admin_client: AsyncClient, db: AsyncSession) -> None:
    response = await admin_client.post(
        URL, json={"task_id": await task_id(db, "sin"), **two_step_guide()}
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "That task already has a guide"


async def test_creating_for_an_unknown_task_is_a_404(admin_client: AsyncClient) -> None:
    response = await admin_client.post(URL, json={"task_id": 9999, **two_step_guide()})

    assert (response.status_code, response.json()["detail"]) == (404, "Task not found")


async def test_turning_a_guide_off_hides_it_from_students(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await complete_onboarding(admin_client, "SMU", international=True, home_country="IN")
    guide_id = await sin_guide_id(db)

    response = await admin_client.patch(f"{URL}/{guide_id}/active", json={"is_active": False})

    assert response.status_code == 200
    assert response.json()["is_active"] is False
    sin_page = f"{TASKS}/{await task_id(db, 'sin')}/guide"
    assert (await admin_client.get(sin_page)).status_code == 404


# --- AC5: the student guide player uses the new content as it is ---


async def test_the_student_guide_shows_an_admin_created_guide(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await complete_onboarding(admin_client, "SMU", international=True, home_country="IN")
    phone = await task_id(db, "phone-plan")
    await admin_client.post(URL, json={"task_id": phone, **two_step_guide()})

    response = await admin_client.get(f"{TASKS}/{phone}/guide")

    assert response.status_code == 200, response.text
    assert [s["title"] for s in response.json()["steps"]] == ["Pick a plan", "Did you sign up?"]
    task_page = (await admin_client.get(f"{TASKS}/{phone}")).json()
    assert task_page["has_guide"] is True


async def test_the_student_guide_follows_an_edit(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await complete_onboarding(admin_client, "SMU", international=True, home_country="IN")
    guide = seeded_sin()
    guide["steps"][0]["title"] = "What a SIN is"
    await admin_client.put(f"{URL}/{await sin_guide_id(db)}", json=guide)

    response = await admin_client.get(f"{TASKS}/{await task_id(db, 'sin')}/guide")

    assert response.json()["steps"][0]["title"] == "What a SIN is"


async def test_a_checklist_can_require_every_tick(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    # #23: "Checklist (tick all to continue)" is per guide; the editor offers it as a checkbox.
    guide = seeded_sin()
    next(step for step in guide["steps"] if step["id"] == "documents")["requireAll"] = True
    guide_id = await sin_guide_id(db)

    response = await admin_client.put(f"{URL}/{guide_id}", json=guide)

    assert response.status_code == 200, response.text
    saved = (await admin_client.get(f"{URL}/{guide_id}")).json()
    flags = {step["id"]: step["requireAll"] for step in saved["steps"]}
    assert flags["documents"] is True
    assert flags["about"] is False


@pytest.mark.parametrize(
    ("step_id", "value"),
    [("about", True), ("documents", "yes")],
    ids=["not a checklist", "not true or false"],
)
async def test_require_all_needs_a_checklist_and_true_or_false(
    admin_client: AsyncClient, db: AsyncSession, step_id: str, value: Any
) -> None:
    guide = seeded_sin()
    next(step for step in guide["steps"] if step["id"] == step_id)["requireAll"] = value
    guide_id = await sin_guide_id(db)

    response = await admin_client.put(f"{URL}/{guide_id}", json=guide)

    assert response.status_code == 422
    assert (await admin_client.get(f"{URL}/{guide_id}")).json()["version"] == 1


async def test_a_new_guide_that_breaks_a_rule_is_refused(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    guide = two_step_guide()
    _go_to_unknown_step_on(guide)

    response = await admin_client.post(
        URL, json={"task_id": await task_id(db, "phone-plan"), **guide}
    )

    assert response.status_code == 422
    assert "goes to unknown step" in response.json()["detail"]


def _go_to_unknown_step_on(guide: dict[str, Any]) -> None:
    question = next(step for step in guide["steps"] if step["type"] == "question")
    question["options"][0]["goTo"] = "not-a-step"


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [("PUT", "/9999", "guide"), ("PATCH", "/9999/active", {"is_active": False})],
)
async def test_changing_an_unknown_guide_is_a_404(
    admin_client: AsyncClient, method: str, path: str, body: Any
) -> None:
    payload = two_step_guide() if body == "guide" else body

    response = await admin_client.request(method, f"{URL}{path}", json=payload)

    assert (response.status_code, response.json()["detail"]) == (404, "Guide not found")
