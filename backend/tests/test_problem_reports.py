"""#48/#111 "Report a problem" (student) and #112 the admin report queue (A5)."""

from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ProblemReport, Task, User
from app.seed.loader import load_all
from tests.helpers import complete_onboarding

TASKS = "/api/v1/checklist/tasks"
QUEUE = "/api/v1/admin/reports"

QUEUE_FIELDS = {
    "id",
    "task",
    "reason",
    "comment",
    "status",
    "created_at",
    "updated_at",
    "action_taken",
    "handled_by_email",
    "resolved_at",
}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient) -> AsyncClient:
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


async def make_admin(db: AsyncSession) -> None:
    """The signed-in student also gets the admin role, so one client reports and triages."""
    await db.execute(update(User).values(is_admin=True))
    await db.commit()


async def task_id(db: AsyncSession, slug: str = "sin") -> int:
    return await db.scalar(select(Task.id).where(Task.slug == slug))


async def report(client: AsyncClient, task: int, **body: Any) -> Response:
    return await client.post(f"{TASKS}/{task}/report", json=body)


async def reported(client: AsyncClient, db: AsyncSession, **body: Any) -> int:
    response = await report(client, await task_id(db), **body)
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def rows(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(ProblemReport))


async def act(client: AsyncClient, report_id: int, action: str) -> Response:
    return await client.patch(f"{QUEUE}/{report_id}", json={"action": action})


async def tab(client: AsyncClient, status: str | None = None) -> list[dict[str, Any]]:
    response = await client.get(QUEUE, params={"status": status} if status else None)
    assert response.status_code == 200, response.text
    return response.json()


# --- student: reporting ---


@pytest.mark.parametrize("reason", ["wrong_information", "scam", "spam", "harassment"])
async def test_a_report_needs_only_a_reason(
    student: AsyncClient, db: AsyncSession, reason: str
) -> None:
    response = await report(student, await task_id(db), reason=reason)

    assert response.status_code == 201, response.text
    assert response.json() == {
        "id": response.json()["id"],
        "reason": reason,
        "comment": None,
        "status": "open",
    }


async def test_reporting_again_updates_the_first_report(
    student: AsyncClient, db: AsyncSession
) -> None:
    first = await reported(student, db, reason="wrong_information")

    again = await report(student, await task_id(db), reason="scam", comment="Asks for a fee.")

    assert again.status_code == 200
    assert again.json() == {
        "id": first,
        "reason": "scam",
        "comment": "Asks for a fee.",
        "status": "open",
    }
    assert await rows(db) == 1


async def test_other_needs_a_comment(student: AsyncClient, db: AsyncSession) -> None:
    sin = await task_id(db)

    assert (await report(student, sin, reason="other")).status_code == 422
    assert (await report(student, sin, reason="other", comment="   ")).status_code == 422
    assert (await report(student, sin, reason="other", comment="Broken link")).status_code == 201


@pytest.mark.parametrize(("length", "status"), [(1000, 201), (1001, 422)])
async def test_comment_is_at_most_1000_characters(
    student: AsyncClient, db: AsyncSession, length: int, status: int
) -> None:
    response = await report(student, await task_id(db), reason="spam", comment="a" * length)

    assert response.status_code == status


@pytest.mark.parametrize("body", [{}, {"reason": "rude"}, {"reason": "spam", "extra": 1}])
async def test_a_known_reason_is_required(
    student: AsyncClient, db: AsyncSession, body: dict[str, Any]
) -> None:
    assert (await report(student, await task_id(db), **body)).status_code == 422


async def test_comment_holding_a_sin_is_refused_and_not_stored(
    student: AsyncClient, db: AsyncSession
) -> None:
    # CLAUDE.md §8: never accept or store a SIN.
    response = await report(student, await task_id(db), reason="other", comment="My SIN 123456789")

    assert response.status_code == 422
    assert await rows(db) == 0


async def test_task_that_does_not_apply_cannot_be_reported(
    student: AsyncClient, db: AsyncSession
) -> None:
    upass = await task_id(db, "dal-upass")

    assert (await report(student, upass, reason="spam")).status_code == 404


async def test_personal_tasks_have_no_report_link(student: AsyncClient) -> None:
    created = await student.post(
        "/api/v1/checklist/personal-tasks", json={"title": "Buy boots", "due_date": None}
    )

    response = await student.post(
        f"/api/v1/checklist/personal-tasks/{created.json()['id']}/report", json={"reason": "spam"}
    )

    assert response.status_code == 404


async def test_reporting_needs_onboarding_and_sign_in(
    signed_in: AsyncClient, client: AsyncClient, db: AsyncSession
) -> None:
    sin = await task_id(db)

    assert (await report(signed_in, sin, reason="spam")).status_code == 409
    signed_in.cookies.clear()
    assert (await report(client, sin, reason="spam")).status_code == 401


# --- admin: the queue ---


async def test_a_new_report_appears_in_open(student: AsyncClient, db: AsyncSession) -> None:
    report_id = await reported(student, db, reason="scam", comment="Asks for a fee.")
    await make_admin(db)

    [row] = await tab(student)

    assert set(row) == QUEUE_FIELDS  # no reporter: the queue is anonymous
    assert row["id"] == report_id
    assert row["task"] == {
        "id": await task_id(db),
        "title": "Apply for a Social Insurance Number (SIN)",
    }
    assert (row["reason"], row["comment"], row["status"]) == ("scam", "Asks for a fee.", "open")
    assert (row["handled_by_email"], row["resolved_at"], row["action_taken"]) == (None, None, None)


@pytest.mark.parametrize(
    ("action", "moved_to"), [("resolve", "resolved"), ("dismiss", "dismissed")]
)
async def test_resolve_or_dismiss_moves_it_to_its_tab_with_who_and_when(
    student: AsyncClient, db: AsyncSession, action: str, moved_to: str
) -> None:
    report_id = await reported(student, db, reason="spam")
    await make_admin(db)

    response = await act(student, report_id, action)

    assert response.status_code == 200, response.text
    assert await tab(student, "open") == []
    [row] = await tab(student, moved_to)
    assert row["status"] == moved_to
    assert row["handled_by_email"] == "student@dal.ca"
    assert row["resolved_at"] is not None


async def test_hide_removes_the_task_from_students(student: AsyncClient, db: AsyncSession) -> None:
    report_id = await reported(student, db, reason="scam")
    await make_admin(db)

    row = (await act(student, report_id, "hide")).json()

    assert (row["status"], row["action_taken"]) == ("resolved", "hidden")
    sin = await db.scalar(select(Task).where(Task.slug == "sin"))
    await db.refresh(sin)
    assert sin.is_active is False
    assert (await student.get(f"{TASKS}/{sin.id}")).status_code == 404


async def test_reporting_after_it_was_handled_opens_a_new_report(
    student: AsyncClient, db: AsyncSession
) -> None:
    first = await reported(student, db, reason="spam")
    await make_admin(db)
    await act(student, first, "dismiss")

    second = await reported(student, db, reason="wrong_information")

    assert second != first
    assert [row["id"] for row in await tab(student, "open")] == [second]


async def test_a_handled_report_cannot_be_handled_again(
    student: AsyncClient, db: AsyncSession
) -> None:
    report_id = await reported(student, db, reason="spam")
    await make_admin(db)
    await act(student, report_id, "resolve")

    assert (await act(student, report_id, "dismiss")).status_code == 409


async def test_students_cannot_see_or_act_on_the_queue(
    student: AsyncClient, db: AsyncSession
) -> None:
    report_id = await reported(student, db, reason="spam")

    assert (await student.get(QUEUE)).status_code == 403
    assert (await act(student, report_id, "resolve")).status_code == 403


async def test_queue_refuses_unknown_reports_actions_and_tabs(
    student: AsyncClient, db: AsyncSession
) -> None:
    report_id = await reported(student, db, reason="spam")
    await make_admin(db)

    assert (await act(student, 99999, "resolve")).status_code == 404
    assert (await act(student, report_id, "delete")).status_code == 422
    assert (await student.get(QUEUE, params={"status": "closed"})).status_code == 422
