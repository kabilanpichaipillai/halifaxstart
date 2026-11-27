"""#61 next-step notification: finishing a task that unlocks others sends one email.

Rules from the client: one email per completion however many tasks it unlocks, nothing when
nothing unlocked, nothing on undo, and the student's next-step switch (#62) is respected.
"""

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Task
from app.seed.loader import load_all
from app.services.email import OutgoingEmail
from tests.conftest import Outbox
from tests.helpers import complete_onboarding

CHECKLIST = "/api/v1/checklist"
NEXT_STEP_SUBJECT = "You finished Apply for a Social Insurance Number"


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient, outbox: Outbox) -> AsyncClient:
    """An international SMU student (SIN, bank account and taxes are all on the checklist), with
    the sign-up emails cleared so each test only sees what it sent."""
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    outbox.messages.clear()
    return signed_in


async def task_id(db: AsyncSession, slug: str) -> int:
    return await db.scalar(select(Task.id).where(Task.slug == slug))


async def set_status(client: AsyncClient, db: AsyncSession, slug: str, status: str) -> Response:
    response = await client.patch(
        f"{CHECKLIST}/tasks/{await task_id(db, slug)}", json={"status": status}
    )
    assert response.status_code == 200, response.text
    return response


def next_step_emails(outbox: Outbox) -> list[OutgoingEmail]:
    return [email for email in outbox.messages if email.subject.startswith("You finished")]


async def test_marking_sin_done_sends_one_email_listing_what_it_unlocked(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await set_status(student, db, "sin", "done")

    [email] = next_step_emails(outbox)
    assert email.to == "student@dal.ca"
    assert email.subject.startswith(NEXT_STEP_SUBJECT)
    assert "You can now: Open a bank account, File your taxes" in email.body
    assert f"/tasks/{await task_id(db, 'bank-account')}" in email.body
    assert f"/tasks/{await task_id(db, 'file-taxes')}" in email.body


async def test_applied_counts_as_finishing(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await set_status(student, db, "sin", "applied")

    assert len(next_step_emails(outbox)) == 1


async def test_a_task_that_unlocks_nothing_sends_no_email(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await set_status(student, db, "phone-plan", "done")

    assert next_step_emails(outbox) == []


@pytest.mark.parametrize("back_to", ["not_started", "in_progress"])
async def test_undoing_sends_nothing(
    student: AsyncClient, db: AsyncSession, outbox: Outbox, back_to: str
) -> None:
    await set_status(student, db, "sin", "done")

    await set_status(student, db, "sin", back_to)

    assert len(next_step_emails(outbox)) == 1


async def test_going_from_applied_to_done_unlocks_nothing_new(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await set_status(student, db, "sin", "applied")

    await set_status(student, db, "sin", "done")

    assert len(next_step_emails(outbox)) == 1


async def test_no_email_when_the_next_step_switch_is_off(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    switch_off = {"next_step_emails": False}
    assert (await student.patch("/api/v1/notifications/settings", json=switch_off)).is_success

    response = await set_status(student, db, "sin", "done")

    # The toast still gets the list: the switch is only about email.
    assert [task["title"] for task in response.json()["unlocked"]] == [
        "Open a bank account",
        "File your taxes",
    ]
    assert next_step_emails(outbox) == []


async def test_other_switches_off_still_send_it(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    others_off = {"deadline_reminders": False, "weekly_summary": False}
    assert (await student.patch("/api/v1/notifications/settings", json=others_off)).is_success

    await set_status(student, db, "sin", "done")

    assert len(next_step_emails(outbox)) == 1


async def test_the_email_can_unsubscribe_from_next_step_emails(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await set_status(student, db, "sin", "done")

    [email] = next_step_emails(outbox)
    assert email.unsubscribe_url is not None
    assert "type=next_step_emails" in email.unsubscribe_url


async def test_personal_tasks_never_send_one(student: AsyncClient, outbox: Outbox) -> None:
    created = await student.post(f"{CHECKLIST}/personal-tasks", json={"title": "Buy bedding"})
    personal_id = created.json()["id"]

    await student.patch(f"{CHECKLIST}/personal-tasks/{personal_id}", json={"status": "done"})

    assert next_step_emails(outbox) == []


async def test_finishing_the_sin_guide_sends_one_email(
    student: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    guide = f"{CHECKLIST}/tasks/{await task_id(db, 'sin')}/guide"
    answers = {"study-permit": "yes", "method": "online"}
    assert (await student.put(guide, json={"step": "confirm", "answers": answers})).is_success

    assert (await student.post(f"{guide}/finish")).status_code == 200

    [email] = next_step_emails(outbox)
    assert "You can now: Open a bank account, File your taxes" in email.body
