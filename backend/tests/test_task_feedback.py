"""#59 "Was this helpful?": one changeable answer per student per library task."""

from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Task, TaskFeedback, User
from app.seed.loader import load_all
from tests.helpers import complete_onboarding

TASKS = "/api/v1/checklist/tasks"
NO_ANSWER = {"is_helpful": None, "comment": None}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient) -> AsyncClient:
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


async def task_id(db: AsyncSession, slug: str = "sin") -> int:
    return await db.scalar(select(Task.id).where(Task.slug == slug))


async def answer(client: AsyncClient, task: int, **body: Any) -> Response:
    return await client.put(f"{TASKS}/{task}/feedback", json=body)


async def saved(client: AsyncClient, task: int) -> dict[str, Any]:
    response = await client.get(f"{TASKS}/{task}/feedback")
    assert response.status_code == 200, response.text
    return response.json()


async def rows(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(TaskFeedback))


# --- answering ---


async def test_no_answer_yet(student: AsyncClient, db: AsyncSession) -> None:
    assert await saved(student, await task_id(db)) == NO_ANSWER


async def test_a_thumb_saves_on_its_own(student: AsyncClient, db: AsyncSession) -> None:
    sin = await task_id(db)

    response = await answer(student, sin, is_helpful=True)

    assert response.status_code == 200, response.text
    assert response.json() == {"is_helpful": True, "comment": None}
    # Shown again when the student comes back.
    assert await saved(student, sin) == {"is_helpful": True, "comment": None}


async def test_changing_the_answer_replaces_the_old_one(
    student: AsyncClient, db: AsyncSession
) -> None:
    sin = await task_id(db)
    await answer(student, sin, is_helpful=True)

    await answer(student, sin, is_helpful=False, comment="The office has moved.")

    assert await saved(student, sin) == {"is_helpful": False, "comment": "The office has moved."}
    assert await rows(db) == 1


async def test_each_task_has_its_own_answer(student: AsyncClient, db: AsyncSession) -> None:
    sin, phone = await task_id(db), await task_id(db, "phone-plan")

    await answer(student, sin, is_helpful=True)

    assert await saved(student, phone) == NO_ANSWER


async def test_another_students_answer_is_not_shown(student: AsyncClient, db: AsyncSession) -> None:
    sin = await task_id(db)
    other = User(email="other@dal.ca")
    db.add(other)
    await db.flush()
    db.add(TaskFeedback(user_id=other.id, task_id=sin, is_helpful=False))
    await db.commit()

    assert await saved(student, sin) == NO_ANSWER


# --- the comment ---


@pytest.mark.parametrize(("comment", "stored"), [("  Useful.  ", "Useful."), ("   ", None)])
async def test_comment_is_trimmed_and_a_blank_one_is_none(
    student: AsyncClient, db: AsyncSession, comment: str, stored: str | None
) -> None:
    sin = await task_id(db)

    await answer(student, sin, is_helpful=True, comment=comment)

    assert (await saved(student, sin))["comment"] == stored


@pytest.mark.parametrize(("length", "status"), [(499, 200), (500, 200), (501, 422)])
async def test_comment_is_at_most_500_characters(
    student: AsyncClient, db: AsyncSession, length: int, status: int
) -> None:
    response = await answer(student, await task_id(db), is_helpful=True, comment="a" * length)

    assert response.status_code == status


async def test_comment_holding_a_sin_is_refused_and_not_stored(
    student: AsyncClient, db: AsyncSession
) -> None:
    # CLAUDE.md §8: never accept or store a SIN, even in free text.
    response = await answer(student, await task_id(db), is_helpful=False, comment="123 456 789")

    assert response.status_code == 422
    assert await rows(db) == 0


@pytest.mark.parametrize("body", [{}, {"is_helpful": "yes"}, {"is_helpful": None}])
async def test_the_thumb_is_required_and_a_boolean(
    student: AsyncClient, db: AsyncSession, body: dict[str, Any]
) -> None:
    assert (await answer(student, await task_id(db), **body)).status_code == 422


# --- where there is no feedback ---


async def test_task_that_does_not_apply_takes_no_feedback(
    student: AsyncClient, db: AsyncSession
) -> None:
    # #19: an SMU student never sees the Dal U-Pass.
    upass = await task_id(db, "dal-upass")

    assert (await answer(student, upass, is_helpful=True)).status_code == 404
    assert (await student.get(f"{TASKS}/{upass}/feedback")).status_code == 404
    assert (await answer(student, 99999, is_helpful=True)).status_code == 404


async def test_personal_tasks_have_no_feedback(student: AsyncClient) -> None:
    created = await student.post(
        "/api/v1/checklist/personal-tasks", json={"title": "Buy boots", "due_date": None}
    )
    personal = created.json()["id"]

    response = await student.put(
        f"/api/v1/checklist/personal-tasks/{personal}/feedback", json={"is_helpful": True}
    )

    # There is no feedback route for personal tasks at all.
    assert response.status_code == 404


async def test_feedback_needs_finished_onboarding(signed_in: AsyncClient, db: AsyncSession) -> None:
    assert (await answer(signed_in, await task_id(db), is_helpful=True)).status_code == 409


async def test_feedback_needs_sign_in(client: AsyncClient, db: AsyncSession) -> None:
    assert (await answer(client, await task_id(db), is_helpful=True)).status_code == 401
