from datetime import datetime
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, Task
from app.seed.loader import load_all
from tests.helpers import complete_onboarding

TASKS = "/api/v1/checklist/tasks"

# The checklist row's fields plus the task page's (frontend/src/api/httpChecklistApi.js, #18).
DETAIL_FIELDS = {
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
    "effective_group",
    "deadline_state",
    "full_description",
    "required_documents",
    "ticked_documents",
    "official_links",
    "source_url",
    "last_verified_at",
    "has_guide",
    "place",
}

WEEKDAY = [{"opens": "08:30", "closes": "16:00"}]
# Its own slug: the seed already has the real Halifax office as service-canada-halifax.
SERVICE_CANADA = {
    "slug": "test-service-canada",
    "name": "Service Canada Centre",
    "type": "government",
    "address": "1 Test Street, Halifax, NS",
    "phone": "902-555-0170",
    "operating_hours": {
        "mon": WEEKDAY,
        "tue": WEEKDAY,
        "wed": WEEKDAY,
        "thu": WEEKDAY,
        "fri": WEEKDAY,
        "sat": [],
        "sun": [],
    },
    "holiday_closures": [{"date": "2026-12-25", "name": "Christmas Day"}],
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


async def get_task(db: AsyncSession, slug: str) -> Task:
    return await db.scalar(select(Task).where(Task.slug == slug))


async def detail(client: AsyncClient, db: AsyncSession, slug: str) -> dict[str, Any]:
    response = await client.get(f"{TASKS}/{await task_id(db, slug)}")
    assert response.status_code == 200, response.text
    return response.json()


async def tick(
    client: AsyncClient, db: AsyncSession, slug: str, document: str, ticked: Any = True
) -> Response:
    return await client.patch(
        f"{TASKS}/{await task_id(db, slug)}/documents",
        json={"document": document, "ticked": ticked},
    )


# --- GET /checklist/tasks/{id} (#18) ---


async def test_task_page_has_the_contract_fields(student: AsyncClient, db: AsyncSession) -> None:
    body = await detail(student, db, "sin")

    assert set(body) == DETAIL_FIELDS
    assert body["title"] == "Apply for a Social Insurance Number (SIN)"
    assert body["required_documents"] == ["Passport", "Study permit"]
    assert body["ticked_documents"] == []
    assert body["is_application"] is True


async def test_unverified_seed_content_has_no_links_or_date(
    student: AsyncClient, db: AsyncSession
) -> None:
    body = await detail(student, db, "sin")

    assert body["official_links"] == []
    assert (body["source_url"], body["last_verified_at"]) == (None, None)


@pytest.mark.parametrize(("slug", "has_guide"), [("sin", True), ("phone-plan", False)])
async def test_says_whether_the_task_has_a_guided_application(
    student: AsyncClient, db: AsyncSession, slug: str, has_guide: bool
) -> None:
    # #23: "Start guided application" shows only for a task with an active guide (#24: SIN).
    assert (await detail(student, db, slug))["has_guide"] is has_guide


async def test_the_seeded_sin_task_shows_the_halifax_service_canada_office(
    student: AsyncClient, db: AsyncSession
) -> None:
    # Taken from the official office page (offices.service.canada.ca/en/Office/1515); the
    # task's own text is still unverified seed content, hence no links or date above.
    place = (await detail(student, db, "sin"))["place"]

    assert place["name"] == "Halifax Service Canada Centre and Passport Services"
    assert place["address"] == "1800 Argyle Street, Suite 101, Halifax, NS B3J 3N8"
    assert place["operating_hours"]["mon"] == WEEKDAY
    assert place["operating_hours"]["sun"] == []


async def test_full_description_falls_back_to_the_short_one(
    student: AsyncClient, db: AsyncSession
) -> None:
    body = await detail(student, db, "phone-plan")

    assert body["full_description"] == body["short_description"]


async def test_locked_task_names_what_to_finish_first(
    student: AsyncClient, db: AsyncSession
) -> None:
    body = await detail(student, db, "bank-account")

    assert body["locked"] is True
    assert body["blocked_by"] == [
        {"id": await task_id(db, "sin"), "title": "Apply for a Social Insurance Number (SIN)"}
    ]


async def test_verified_content_shows_its_date_links_and_office(
    student: AsyncClient, db: AsyncSession
) -> None:
    place = Place(**SERVICE_CANADA)
    db.add(place)
    await db.flush()
    sin = await get_task(db, "sin")
    sin.place_id = place.id
    sin.full_description = "Apply in person at a Service Canada Centre."
    sin.official_links = [{"label": "Apply for a SIN", "url": "https://example.org/sin"}]
    sin.source_url = "https://example.org/sin"
    sin.last_verified_at = datetime(2026, 10, 1, 14, 30)
    await db.commit()

    body = await detail(student, db, "sin")

    assert body["full_description"] == "Apply in person at a Service Canada Centre."
    assert body["official_links"] == [
        {"label": "Apply for a SIN", "url": "https://example.org/sin"}
    ]
    assert body["source_url"] == "https://example.org/sin"
    assert body["last_verified_at"] == "2026-10-01"
    assert body["place"] == {
        "name": "Service Canada Centre",
        "address": "1 Test Street, Halifax, NS",
        "phone": "902-555-0170",
        "operating_hours": SERVICE_CANADA["operating_hours"],
        "holiday_closures": [{"date": "2026-12-25", "name": "Christmas Day"}],
    }


async def test_task_that_does_not_apply_is_not_found(
    student: AsyncClient, db: AsyncSession
) -> None:
    # #19: an SMU student never sees the Dal U-Pass.
    assert (await student.get(f"{TASKS}/{await task_id(db, 'dal-upass')}")).status_code == 404
    assert (await student.get(f"{TASKS}/99999")).status_code == 404


async def test_task_page_needs_finished_onboarding(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    assert (await signed_in.get(f"{TASKS}/{await task_id(db, 'sin')}")).status_code == 409


# --- PATCH /checklist/tasks/{id}/documents (#18, #55) ---


async def test_ticking_a_document_is_saved(student: AsyncClient, db: AsyncSession) -> None:
    response = await tick(student, db, "sin", "Passport")

    assert response.status_code == 200
    assert response.json() == {"id": await task_id(db, "sin"), "ticked_documents": ["Passport"]}
    assert (await detail(student, db, "sin"))["ticked_documents"] == ["Passport"]


async def test_ticks_keep_the_task_document_order(student: AsyncClient, db: AsyncSession) -> None:
    await tick(student, db, "sin", "Study permit")

    response = await tick(student, db, "sin", "Passport")

    assert response.json()["ticked_documents"] == ["Passport", "Study permit"]


async def test_unticking_removes_only_that_document(student: AsyncClient, db: AsyncSession) -> None:
    await tick(student, db, "sin", "Passport")
    await tick(student, db, "sin", "Study permit")

    response = await tick(student, db, "sin", "Passport", ticked=False)

    assert response.json()["ticked_documents"] == ["Study permit"]


async def test_ticking_twice_changes_nothing(student: AsyncClient, db: AsyncSession) -> None:
    await tick(student, db, "sin", "Passport")

    response = await tick(student, db, "sin", "Passport")

    assert response.json()["ticked_documents"] == ["Passport"]


async def test_tick_for_a_document_no_longer_listed_is_hidden(
    student: AsyncClient, db: AsyncSession
) -> None:
    await tick(student, db, "sin", "Passport")
    await tick(student, db, "sin", "Study permit")
    sin = await get_task(db, "sin")
    sin.required_documents = ["Passport"]
    await db.commit()

    assert (await detail(student, db, "sin"))["ticked_documents"] == ["Passport"]


@pytest.mark.parametrize(
    ("document", "ticked"),
    [("Birth certificate", True), ("Passport", "yes"), ("Passport", None)],
)
async def test_invalid_tick_is_refused(
    student: AsyncClient, db: AsyncSession, document: str, ticked: Any
) -> None:
    assert (await tick(student, db, "sin", document, ticked)).status_code == 422


async def test_tick_on_a_task_that_does_not_apply_is_not_found(
    student: AsyncClient, db: AsyncSession
) -> None:
    assert (await tick(student, db, "dal-upass", "Passport")).status_code == 404
