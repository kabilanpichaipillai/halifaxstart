from datetime import date, timedelta
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import StudentTaskState, Task
from app.seed.loader import load_all
from app.services.onboarding import today_in_halifax
from tests.conftest import Outbox
from tests.helpers import complete_onboarding, log_in, sign_up, token_from, verify

CHECKLIST = "/api/v1/checklist"
PERSONAL = f"{CHECKLIST}/personal-tasks"

# Every library row has exactly these fields (frontend/src/api/httpChecklistApi.js), plus
# is_application so the task page knows when to offer "Applied" (#21).
ITEM_FIELDS = {
    "id",
    "title",
    "short_description",
    "category",
    "priority_group",
    "estimated_time_minutes",
    "is_personal",
    "is_application",
    "due_date",
    "status",
    "locked",
    "blocked_by",
    # #168: worked out on the server in Halifax time.
    "deadline_state",
    "effective_group",
}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


async def onboard(
    client: AsyncClient, school: str, international: bool, arrival: date | None = None
) -> None:
    await complete_onboarding(
        client, school, international, "IN" if international else "CA", arrival
    )


async def checklist(client: AsyncClient) -> dict[str, Any]:
    response = await client.get(CHECKLIST)
    assert response.status_code == 200
    return response.json()


async def tasks_by_title(client: AsyncClient) -> dict[str, dict[str, Any]]:
    """Library rows keyed by title, so tests can name tasks without knowing ids."""
    return {t["title"]: t for t in (await checklist(client))["tasks"] if not t["is_personal"]}


async def task(client: AsyncClient, title_start: str) -> dict[str, Any]:
    rows = await tasks_by_title(client)
    matches = [row for title, row in rows.items() if title.startswith(title_start)]
    assert len(matches) == 1, f"expected one task starting {title_start!r}"
    return matches[0]


async def set_status(client: AsyncClient, task_id: int, status: str) -> Response:
    return await client.patch(f"{CHECKLIST}/tasks/{task_id}", json={"status": status})


async def add_personal(client: AsyncClient, **body: Any) -> Response:
    return await client.post(PERSONAL, json={"title": "Buy bedding", "due_date": None} | body)


@pytest.fixture
async def international_smu(signed_in: AsyncClient) -> AsyncClient:
    await onboard(signed_in, "SMU", international=True)
    return signed_in


@pytest.fixture
async def domestic_dal(signed_in: AsyncClient) -> AsyncClient:
    await onboard(signed_in, "DAL", international=False)
    return signed_in


@pytest.fixture
async def dal_upass_id(db: AsyncSession) -> int:
    return await db.scalar(select(Task.id).where(Task.slug == "dal-upass"))


# --- access ---


async def test_checklist_needs_sign_in(client: AsyncClient) -> None:
    assert (await client.get(CHECKLIST)).status_code == 401


async def test_checklist_needs_a_verified_email(client: AsyncClient) -> None:
    await sign_up(client)
    await log_in(client)

    assert (await client.get(CHECKLIST)).status_code == 403


async def test_checklist_needs_finished_onboarding(signed_in: AsyncClient) -> None:
    assert (await signed_in.get(CHECKLIST)).status_code == 409


# --- the list (#17, #19, #22) ---


async def test_rows_have_the_contract_fields(international_smu: AsyncClient) -> None:
    body = await checklist(international_smu)

    assert body["display_name"] is None
    assert body["tasks"]
    assert all(set(row) == ITEM_FIELDS for row in body["tasks"])


async def test_new_student_starts_with_nothing_done(international_smu: AsyncClient) -> None:
    rows = (await checklist(international_smu))["tasks"]

    assert {row["status"] for row in rows} == {"not_started"}


async def test_smu_student_gets_the_bus_pass_not_the_dal_upass(
    international_smu: AsyncClient,
) -> None:
    titles = set(await tasks_by_title(international_smu))

    assert "Get your student bus pass" in titles
    assert "Activate your Dal U-Pass" not in titles


async def test_dal_student_gets_the_upass_not_the_bus_pass(domestic_dal: AsyncClient) -> None:
    titles = set(await tasks_by_title(domestic_dal))

    assert "Activate your Dal U-Pass" in titles
    assert "Get your student bus pass" not in titles


async def test_domestic_student_sees_no_international_only_tasks(
    domestic_dal: AsyncClient,
) -> None:
    titles = set(await tasks_by_title(domestic_dal))

    assert not {t for t in titles if "SIN" in t or "study permit" in t or "GIC" in t}
    assert "Apply for MSI health coverage" not in titles


async def test_due_dates_follow_arrival_fixed_date_or_none(signed_in: AsyncClient) -> None:
    arrival = today_in_halifax() + timedelta(days=30)
    await onboard(signed_in, "SMU", international=True, arrival=arrival)

    assert (await task(signed_in, "Apply for a Social Insurance"))["due_date"] == (
        arrival + timedelta(days=14)
    ).isoformat()
    assert (await task(signed_in, "File your taxes"))["due_date"] == "2027-04-30"
    assert (await task(signed_in, "Find a place to live"))["due_date"] is None


# --- urgency and progress (#168) ---


async def bank_account_due_in(client: AsyncClient, days: int) -> dict[str, Any]:
    # The bank account task (usually Do soon) is due 21 days after arrival.
    arrival = today_in_halifax() + timedelta(days=days - 21)
    await onboard(client, "SMU", international=True, arrival=arrival)
    return await task(client, "Open a bank account")


async def test_task_due_in_5_days_shows_in_do_now(signed_in: AsyncClient) -> None:
    bank = await bank_account_due_in(signed_in, 5)

    assert bank["priority_group"] == "do_soon"
    assert bank["effective_group"] == "do_now"
    assert bank["deadline_state"] == "ok"


async def test_overdue_task_is_flagged_and_moved_to_do_now(signed_in: AsyncClient) -> None:
    bank = await bank_account_due_in(signed_in, -1)

    assert bank["deadline_state"] == "overdue"
    assert bank["effective_group"] == "do_now"


async def test_task_due_in_8_days_stays_in_its_group(signed_in: AsyncClient) -> None:
    bank = await bank_account_due_in(signed_in, 8)

    assert bank["effective_group"] == "do_soon"


async def test_progress_starts_at_nothing_done(international_smu: AsyncClient) -> None:
    body = await checklist(international_smu)

    assert body["progress"] == {"done": 0, "total": len(body["tasks"])}


async def test_progress_counts_done_tasks_including_personal_ones(
    international_smu: AsyncClient,
) -> None:
    library = await tasks_by_title(international_smu)
    await set_status(international_smu, library["Get your student ID card"]["id"], "done")
    await set_status(
        international_smu, library["Apply for a Social Insurance Number (SIN)"]["id"], "applied"
    )
    personal = (await add_personal(international_smu)).json()
    await international_smu.patch(f"{PERSONAL}/{personal['id']}", json={"status": "done"})

    body = await checklist(international_smu)

    # Applied isn't Done yet, so it doesn't fill the bar.
    assert body["progress"] == {"done": 2, "total": len(library) + 1}


# --- locks and status (#20, #21) ---


async def test_bank_account_is_locked_until_sin_is_finished(
    international_smu: AsyncClient,
) -> None:
    sin = await task(international_smu, "Apply for a Social Insurance")
    bank = await task(international_smu, "Open a bank account")

    assert bank["locked"] is True
    assert bank["blocked_by"] == [{"id": sin["id"], "title": sin["title"]}]


async def test_hidden_prerequisite_never_locks(domestic_dal: AsyncClient) -> None:
    bank = await task(domestic_dal, "Open a bank account")

    assert (bank["locked"], bank["blocked_by"]) == (False, [])


async def test_finishing_sin_unlocks_the_bank_account(international_smu: AsyncClient) -> None:
    sin = await task(international_smu, "Apply for a Social Insurance")
    bank = await task(international_smu, "Open a bank account")
    taxes = await task(international_smu, "File your taxes")

    response = await set_status(international_smu, sin["id"], "done")

    assert response.status_code == 200
    # Bank and taxes both depend only on SIN (#20 starting dependencies).
    assert response.json() == {
        "id": sin["id"],
        "status": "done",
        "unlocked": [
            {"id": bank["id"], "title": bank["title"]},
            {"id": taxes["id"], "title": taxes["title"]},
        ],
    }
    assert (await task(international_smu, "Open a bank account"))["locked"] is False


async def test_undoing_sin_relocks_the_bank_account(international_smu: AsyncClient) -> None:
    sin = await task(international_smu, "Apply for a Social Insurance")
    await set_status(international_smu, sin["id"], "done")

    response = await set_status(international_smu, sin["id"], "not_started")

    assert response.json()["unlocked"] == []
    assert (await task(international_smu, "Open a bank account"))["locked"] is True


async def test_applied_unlocks_like_done(international_smu: AsyncClient) -> None:
    sin = await task(international_smu, "Apply for a Social Insurance")

    response = await set_status(international_smu, sin["id"], "applied")

    unlocked = [row["title"] for row in response.json()["unlocked"]]
    assert unlocked == ["Open a bank account", "File your taxes"]


async def test_applied_is_refused_on_a_non_application_task(
    international_smu: AsyncClient,
) -> None:
    phone = await task(international_smu, "Get a Canadian phone plan")

    response = await set_status(international_smu, phone["id"], "applied")

    assert response.status_code == 422


async def test_locked_task_status_can_still_change(international_smu: AsyncClient) -> None:
    bank = await task(international_smu, "Open a bank account")

    response = await set_status(international_smu, bank["id"], "in_progress")

    assert response.status_code == 200
    assert (await task(international_smu, "Open a bank account"))["status"] == "in_progress"


async def test_unknown_status_is_refused(international_smu: AsyncClient) -> None:
    phone = await task(international_smu, "Get a Canadian phone plan")

    assert (await set_status(international_smu, phone["id"], "finished")).status_code == 422


async def test_task_that_does_not_apply_is_not_found(
    international_smu: AsyncClient, dal_upass_id: int
) -> None:
    assert (await set_status(international_smu, dal_upass_id, "done")).status_code == 404
    assert (await set_status(international_smu, 99_999, "done")).status_code == 404


async def test_done_records_the_date_and_undo_clears_it(
    international_smu: AsyncClient, db: AsyncSession
) -> None:
    phone = await task(international_smu, "Get a Canadian phone plan")

    await set_status(international_smu, phone["id"], "done")
    state = await db.scalar(
        select(StudentTaskState)
        .where(StudentTaskState.task_id == phone["id"])
        .execution_options(populate_existing=True)
    )
    assert state.completed_at is not None

    await set_status(international_smu, phone["id"], "in_progress")
    await db.refresh(state)
    assert state.completed_at is None


async def test_status_survives_logging_out_and_in(international_smu: AsyncClient) -> None:
    phone = await task(international_smu, "Get a Canadian phone plan")
    await set_status(international_smu, phone["id"], "done")

    await international_smu.post("/api/v1/auth/logout")
    await log_in(international_smu)

    assert (await task(international_smu, "Get a Canadian phone plan"))["status"] == "done"


# --- personal tasks (#21) ---


async def test_add_personal_task(international_smu: AsyncClient) -> None:
    due = (today_in_halifax() + timedelta(days=30)).isoformat()
    response = await add_personal(international_smu, due_date=due, notes="IKEA")

    assert response.status_code == 201
    body = response.json()
    assert set(body) == ITEM_FIELDS
    assert body | {"id": 0} == {
        "id": 0,
        "title": "Buy bedding",
        "short_description": "",
        "category": "personal",
        "priority_group": "do_soon",
        "estimated_time_minutes": None,
        "is_personal": True,
        "is_application": False,
        "due_date": due,
        "status": "not_started",
        "deadline_state": "ok",
        "effective_group": "do_soon",
        "locked": False,
        "blocked_by": [],
    }


async def test_personal_task_appears_on_the_checklist(international_smu: AsyncClient) -> None:
    created = (await add_personal(international_smu)).json()

    personal = [row for row in (await checklist(international_smu))["tasks"] if row["is_personal"]]

    assert personal == [created]


@pytest.mark.parametrize(
    "body",
    [
        {"title": ""},
        {"title": "   "},
        {"title": "x" * 256},
        {"notes": "x" * 1001},
        {"due_date": "01/11/2026"},
    ],
)
async def test_invalid_personal_task_is_refused(
    international_smu: AsyncClient, body: dict[str, Any]
) -> None:
    assert (await add_personal(international_smu, **body)).status_code == 422


async def test_personal_task_limits_are_inclusive(international_smu: AsyncClient) -> None:
    response = await add_personal(international_smu, title="x" * 255, notes="y" * 1000)

    assert response.status_code == 201


async def test_get_personal_task(international_smu: AsyncClient) -> None:
    created = (await add_personal(international_smu, notes="Queen size")).json()

    response = await international_smu.get(f"{PERSONAL}/{created['id']}")

    assert response.status_code == 200
    assert response.json() == {
        "id": created["id"],
        "title": "Buy bedding",
        "due_date": None,
        "notes": "Queen size",
        "status": "not_started",
    }


async def test_personal_task_status_change(international_smu: AsyncClient) -> None:
    created = (await add_personal(international_smu)).json()

    response = await international_smu.patch(f"{PERSONAL}/{created['id']}", json={"status": "done"})

    assert response.json() == {"id": created["id"], "status": "done", "unlocked": []}


async def test_personal_task_cannot_be_applied(international_smu: AsyncClient) -> None:
    created = (await add_personal(international_smu)).json()

    response = await international_smu.patch(
        f"{PERSONAL}/{created['id']}", json={"status": "applied"}
    )

    assert response.status_code == 422


async def test_personal_tasks_are_private(international_smu: AsyncClient, outbox: Outbox) -> None:
    created = (await add_personal(international_smu)).json()

    # A second student signs up, activates their account and signs in on the same client.
    international_smu.cookies.clear()
    await sign_up(international_smu, email="other@smu.ca")
    await verify(international_smu, token_from(outbox.messages[-1]))
    await log_in(international_smu, email="other@smu.ca")
    await onboard(international_smu, "SMU", international=True)

    url = f"{PERSONAL}/{created['id']}"
    assert (await international_smu.get(url)).status_code == 404
    patch = await international_smu.patch(url, json={"status": "done"})
    assert patch.status_code == 404
    rows = (await checklist(international_smu))["tasks"]
    assert not [row for row in rows if row["is_personal"]]
