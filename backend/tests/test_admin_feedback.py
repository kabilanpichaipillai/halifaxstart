"""#49 (A6) feedback ranking: tasks ranked by how unhelpful students found them."""

from datetime import datetime
from itertools import count
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import StudentTaskState, Task, TaskFeedback, User
from app.seed.loader import load_all
from tests.conftest import Outbox
from tests.helpers import complete_onboarding, log_in, sign_up, token_from, verify

RANKING = "/api/v1/admin/feedback"
_students = count(1)


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


async def task_id(db: AsyncSession, slug: str) -> int:
    return await db.scalar(select(Task.id).where(Task.slug == slug))


async def give(
    db: AsyncSession,
    slug: str,
    *answers: bool,
    comments: list[str | None] | None = None,
    at: list[datetime] | None = None,
) -> None:
    """One answer per new student on the task: `True` is thumbs up."""
    tid = await task_id(db, slug)
    for index, is_helpful in enumerate(answers):
        student = User(email=f"student{next(_students)}@dal.ca")
        db.add(student)
        await db.flush()
        row = TaskFeedback(user_id=student.id, task_id=tid, is_helpful=is_helpful)
        row.comment = comments[index] if comments else None
        if at:
            row.updated_at = at[index]
        db.add(row)
    await db.commit()


async def ranking(client: AsyncClient) -> dict[str, Any]:
    response = await client.get(RANKING)
    assert response.status_code == 200, response.text
    return response.json()


def titles(rows: list[dict[str, Any]]) -> list[str]:
    return [row["task"]["title"] for row in rows]


def row_for(rows: list[dict[str, Any]], title_start: str) -> dict[str, Any]:
    [row] = [row for row in rows if row["task"]["title"].startswith(title_start)]
    return row


# --- access ---


@pytest.mark.parametrize("path", [RANKING, f"{RANKING}/tasks/1"])
async def test_signed_out_is_401(client: AsyncClient, path: str) -> None:
    assert (await client.get(path)).status_code == 401


@pytest.mark.parametrize("path", [RANKING, f"{RANKING}/tasks/1"])
async def test_a_student_is_403(signed_in: AsyncClient, path: str) -> None:
    assert (await signed_in.get(path)).status_code == 403


# --- the ranking ---


async def test_with_no_feedback_every_active_task_waits_for_data(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    active = await db.scalar(select(Task.id).where(Task.is_active).limit(1))
    body = await ranking(admin_client)

    assert body["min_responses"] == 3
    assert body["ranked"] == []
    waiting = {row["task"]["id"]: row for row in body["not_enough_data"]}
    assert waiting[active] == {
        "task": {"id": active, "title": waiting[active]["task"]["title"]},
        "is_active": True,
        "helpful": 0,
        "not_helpful": 0,
        "responses": 0,
        "percent_helpful": None,
        "comment_count": 0,
    }


async def test_ranks_worst_first_with_the_table_columns(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await give(db, "phone-plan", True, True, True)
    await give(db, "sin", True, False, False, False, comments=["Wrong office", None, "Old", "  "])
    await give(db, "bank-account", True, True, False)

    ranked = (await ranking(admin_client))["ranked"]

    assert titles(ranked) == [
        "Apply for a Social Insurance Number (SIN)",
        "Open a bank account",
        "Get a Canadian phone plan",
    ]
    sin = ranked[0]
    assert (sin["helpful"], sin["not_helpful"], sin["responses"]) == (1, 3, 4)
    assert sin["percent_helpful"] == 25
    # A blank comment isn't a comment (the student API stores it as null anyway).
    assert sin["comment_count"] == 2
    assert ranked[1]["percent_helpful"] == 67
    assert ranked[2]["percent_helpful"] == 100


@pytest.mark.parametrize(("responses", "ranked"), [(2, False), (3, True)])
async def test_three_responses_are_enough_to_rank(
    admin_client: AsyncClient, db: AsyncSession, responses: int, ranked: bool
) -> None:
    await give(db, "phone-plan", *[False] * responses)

    body = await ranking(admin_client)

    in_ranked = "Get a Canadian phone plan" in titles(body["ranked"])
    in_waiting = "Get a Canadian phone plan" in titles(body["not_enough_data"])
    assert (in_ranked, in_waiting) == (ranked, not ranked)


async def test_equal_percent_puts_more_thumbs_down_first_then_title(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await give(db, "phone-plan", False, False, False)
    await give(db, "sin", False, False, False, False)
    await give(db, "bank-account", False, False, False)

    ranked = (await ranking(admin_client))["ranked"]

    assert titles(ranked) == [
        "Apply for a Social Insurance Number (SIN)",
        "Get a Canadian phone plan",
        "Open a bank account",
    ]


@pytest.mark.parametrize(
    ("up", "down", "percent"),
    [(1, 7, 13), (1, 2, 33), (2, 1, 67), (0, 3, 0)],
    ids=["12.5 rounds up", "33.3", "66.7", "none helpful"],
)
async def test_percent_helpful_is_a_whole_number_rounded_half_up(
    admin_client: AsyncClient, db: AsyncSession, up: int, down: int, percent: int
) -> None:
    await give(db, "phone-plan", *[True] * up, *[False] * down)

    ranked = (await ranking(admin_client))["ranked"]

    assert row_for(ranked, "Get a Canadian phone plan")["percent_helpful"] == percent


async def test_not_enough_data_lists_most_responses_first_then_title(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await give(db, "sin", True)
    await give(db, "phone-plan", True, False)

    waiting = (await ranking(admin_client))["not_enough_data"]

    assert titles(waiting)[:2] == [
        "Get a Canadian phone plan",
        "Apply for a Social Insurance Number (SIN)",
    ]
    assert row_for(waiting, "Get a Canadian phone plan")["percent_helpful"] == 50


async def test_a_turned_off_task_keeps_its_feedback_but_one_without_any_is_left_out(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await give(db, "phone-plan", False, False, False)
    turned_off = Task.slug.in_(["phone-plan", "winter-ready"])
    await db.execute(update(Task).where(turned_off).values(is_active=False))
    await db.commit()

    body = await ranking(admin_client)

    assert row_for(body["ranked"], "Get a Canadian phone plan")["is_active"] is False
    everything = titles(body["ranked"] + body["not_enough_data"])
    assert "Get ready for winter" not in everything


async def test_personal_tasks_never_appear(admin_client: AsyncClient, db: AsyncSession) -> None:
    student = User(email="private@dal.ca")
    db.add(student)
    await db.flush()
    db.add(StudentTaskState(user_id=student.id, is_personal=True, custom_title="Buy bedding"))
    await db.commit()

    body = await ranking(admin_client)

    assert "Buy bedding" not in str(body)


async def test_ranking_matches_what_test_accounts_answered(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    """Acceptance: three real students answer through the student API; the admin sees it."""
    phone = await task_id(db, "phone-plan")
    for index, is_helpful in enumerate([True, False, True]):
        email = f"tester{index}@dal.ca"
        client.cookies.clear()
        await sign_up(client, email=email)
        await verify(client, token_from(outbox.messages[-1]))
        await log_in(client, email=email)
        await complete_onboarding(client, "DAL", international=False)
        answer = {"is_helpful": is_helpful, "comment": f"Note {index}"}
        response = await client.put(f"/api/v1/checklist/tasks/{phone}/feedback", json=answer)
        assert response.status_code == 200, response.text
    await db.execute(update(User).where(User.email == "tester2@dal.ca").values(is_admin=True))
    await db.commit()

    row = row_for((await ranking(client))["ranked"], "Get a Canadian phone plan")

    assert (row["helpful"], row["not_helpful"], row["percent_helpful"]) == (2, 1, 67)
    assert row["comment_count"] == 3


# --- one task's comments ---


async def test_task_comments_are_newest_first_with_the_counts(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await give(
        db,
        "sin",
        False,
        True,
        False,
        comments=["Oldest", None, "Newest"],
        at=[datetime(2026, 11, 1, 9), datetime(2026, 11, 2, 9), datetime(2026, 11, 3, 9)],
    )
    sin = await task_id(db, "sin")

    response = await admin_client.get(f"{RANKING}/tasks/{sin}")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["task"] == {"id": sin, "title": "Apply for a Social Insurance Number (SIN)"}
    assert (body["helpful"], body["not_helpful"], body["percent_helpful"]) == (1, 2, 33)
    assert body["comments"] == [
        {"is_helpful": False, "comment": "Newest", "updated_at": "2026-11-03T09:00:00"},
        {"is_helpful": False, "comment": "Oldest", "updated_at": "2026-11-01T09:00:00"},
    ]


async def test_comments_are_anonymous(admin_client: AsyncClient, db: AsyncSession) -> None:
    await give(db, "sin", False, comments=["The address is wrong"])
    sin = await task_id(db, "sin")

    body = (await admin_client.get(f"{RANKING}/tasks/{sin}")).json()

    # Only what was said and when: no id, email or name of who said it.
    [comment] = body["comments"]
    assert set(comment) == {"is_helpful", "comment", "updated_at"}
    assert "@dal.ca" not in str(body)


async def test_a_task_with_no_comments_has_an_empty_list(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    phone = await task_id(db, "phone-plan")

    body = (await admin_client.get(f"{RANKING}/tasks/{phone}")).json()

    assert (body["responses"], body["percent_helpful"], body["comments"]) == (0, None, [])


async def test_an_unknown_task_is_404(admin_client: AsyncClient) -> None:
    assert (await admin_client.get(f"{RANKING}/tasks/99999")).status_code == 404
