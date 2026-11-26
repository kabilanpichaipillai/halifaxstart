"""#55 visit pack: GET /api/v1/checklist/tasks/{id}/visit-pack, everything for one office trip."""

from datetime import date, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, Task, User
from app.seed.loader import load_all
from app.services.checklist import TaskNotFound
from app.services.onboarding import today_in_halifax
from app.services.task_page import get_visit_pack
from tests.helpers import SERVICE_CANADA, WEEKDAY, complete_onboarding

TASKS = "/api/v1/checklist/tasks"

VISIT_PACK_FIELDS = {
    "task_id",
    "title",
    "place",
    "required_documents",
    "ticked_documents",
    "today",
    "tomorrow",
    "official_url",
    "directions",
}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient) -> AsyncClient:
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


async def task(db: AsyncSession, slug: str = "sin") -> Task:
    return await db.scalar(select(Task).where(Task.slug == slug))


async def with_office(db: AsyncSession, slug: str = "sin", **changes: Any) -> Task:
    """Sends the task's students to the test Service Canada office."""
    place = Place(**{**SERVICE_CANADA, **changes})
    db.add(place)
    await db.flush()
    linked = await task(db, slug)
    linked.place_id = place.id
    await db.commit()
    return linked


async def visit_pack(client: AsyncClient, task_id: int) -> dict[str, Any]:
    response = await client.get(f"{TASKS}/{task_id}/visit-pack")
    assert response.status_code == 200, response.text
    return response.json()


# --- the eight sections ---


async def test_visit_pack_has_the_contract_fields(student: AsyncClient, db: AsyncSession) -> None:
    sin = await with_office(db, website="https://example.org/sc", typical_wait_minutes=45)

    body = await visit_pack(student, sin.id)

    assert set(body) == VISIT_PACK_FIELDS
    assert (body["task_id"], body["title"]) == (sin.id, "Apply for a Social Insurance Number (SIN)")
    assert body["place"]["name"] == "Service Canada Centre"
    assert body["place"]["typical_wait_minutes"] == 45
    assert body["required_documents"] == ["Passport", "Study permit"]


async def test_today_and_tomorrow_are_halifax_days(student: AsyncClient, db: AsyncSession) -> None:
    sin = await with_office(db)

    body = await visit_pack(student, sin.id)

    today = today_in_halifax()
    assert body["today"]["date"] == today.isoformat()
    assert body["tomorrow"]["date"] == (today + timedelta(days=1)).isoformat()


async def test_ticks_are_shared_with_the_task_page(student: AsyncClient, db: AsyncSession) -> None:
    sin = await with_office(db)
    ticked = await student.patch(
        f"{TASKS}/{sin.id}/documents", json={"document": "Passport", "ticked": True}
    )
    assert ticked.status_code == 200

    assert (await visit_pack(student, sin.id))["ticked_documents"] == ["Passport"]


async def test_directions_start_from_campus_without_an_address(
    student: AsyncClient, db: AsyncSession
) -> None:
    sin = await with_office(db)

    directions = (await visit_pack(student, sin.id))["directions"]

    # #15 (the optional address) isn't built, so every student starts from their campus for now.
    assert directions == {
        "origin": "Saint Mary's University, Halifax",
        "from_campus": True,
        "destination": "1 Test Street, Halifax, NS",
    }


async def test_other_school_has_no_campus_to_start_from(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await complete_onboarding(signed_in, "Other", international=True, home_country="IN")
    sin = await with_office(db)

    directions = (await visit_pack(signed_in, sin.id))["directions"]

    # The phone's maps app then starts from where the student is.
    assert (directions["origin"], directions["from_campus"]) == (None, False)


@pytest.mark.parametrize(
    ("source_url", "website", "expected"),
    [
        ("https://example.org/sin", "https://example.org/sc", "https://example.org/sin"),
        (None, "https://example.org/sc", "https://example.org/sc"),
        (None, None, None),
    ],
)
async def test_official_link_is_the_tasks_source_then_the_offices_site(
    student: AsyncClient,
    db: AsyncSession,
    source_url: str | None,
    website: str | None,
    expected: str | None,
) -> None:
    sin = await with_office(db, website=website)
    sin.source_url = source_url
    await db.commit()

    assert (await visit_pack(student, sin.id))["official_url"] == expected


# --- hours on a fixed day (the service, so no test depends on today's date) ---


async def student_user(db: AsyncSession) -> User:
    return await db.scalar(select(User).where(User.email == "student@dal.ca"))


async def test_a_holiday_today_says_why_it_is_closed(
    student: AsyncClient, db: AsyncSession
) -> None:
    sin = await with_office(db)

    pack = await get_visit_pack(db, await student_user(db), sin.id, today=date(2026, 12, 24))

    assert [day.model_dump(mode="json") for day in (pack.today, pack.tomorrow)] == [
        {"date": "2026-12-24", "periods": WEEKDAY, "holiday": None},
        {"date": "2026-12-25", "periods": [], "holiday": "Christmas Day"},
    ]


# --- refusals ---


async def test_task_without_an_office_has_no_visit_pack(
    student: AsyncClient, db: AsyncSession
) -> None:
    # The seed links SIN to the real Service Canada office, so use a task with no office.
    phone_plan = await task(db, "phone-plan")

    assert (await student.get(f"{TASKS}/{phone_plan.id}/visit-pack")).status_code == 404


async def test_inactive_office_has_no_visit_pack(student: AsyncClient, db: AsyncSession) -> None:
    sin = await with_office(db, is_active=False)

    assert (await student.get(f"{TASKS}/{sin.id}/visit-pack")).status_code == 404


async def test_task_that_does_not_apply_has_no_visit_pack(
    student: AsyncClient, db: AsyncSession
) -> None:
    # #19: an SMU student never sees the Dal U-Pass, even when it has an office.
    upass = await with_office(db, "dal-upass")

    assert (await student.get(f"{TASKS}/{upass.id}/visit-pack")).status_code == 404
    with pytest.raises(TaskNotFound):
        await get_visit_pack(db, await student_user(db), upass.id)


async def test_visit_pack_needs_finished_onboarding(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    sin = await with_office(db)

    assert (await signed_in.get(f"{TASKS}/{sin.id}/visit-pack")).status_code == 409


async def test_visit_pack_needs_sign_in(client: AsyncClient, db: AsyncSession) -> None:
    sin = await with_office(db)

    assert (await client.get(f"{TASKS}/{sin.id}/visit-pack")).status_code == 401
