"""#118/#162 (A10): admins keep the Emergency page's numbers right, each with a verified date."""

from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmergencyContact
from app.seed.loader import load_all
from tests.helpers import complete_onboarding

URL = "/api/v1/admin/emergency-contacts"
EMERGENCY = "/api/v1/emergency"
BODY: dict[str, Any] = {
    "section": "mental_health",
    "name": "Campus counselling",
    "phone": "902-555-0100",
    "school_id": None,
    "sort_order": 30,
}
ROUTES = [
    ("GET", URL, None),
    ("POST", URL, BODY),
    ("PUT", f"{URL}/1", BODY),
    ("PATCH", f"{URL}/1/active", {"is_active": False}),
]
ADMIN_FIELDS = {
    "id",
    "slug",
    "section",
    "name",
    "phone",
    "school_id",
    "school_short_name",
    "sort_order",
    "last_verified_at",
    "is_active",
    "updated_at",
    "updated_by_email",
}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)
    await db.commit()


async def school_ids(client: AsyncClient) -> dict[str, int]:
    return {s["short_name"]: s["id"] for s in (await client.get("/api/v1/schools")).json()}


async def create(client: AsyncClient, **fields: Any) -> dict[str, Any]:
    response = await client.post(URL, json=BODY | fields)
    assert response.status_code == 201, response.text
    return response.json()


async def page_phones(client: AsyncClient) -> set[str]:
    """The numbers the student Emergency page shows to this client."""
    return {row["phone"] for row in (await client.get(EMERGENCY)).json()["contacts"]}


# --- access (A8) ---


@pytest.mark.parametrize(("method", "url", "body"), ROUTES)
async def test_no_sign_in_gets_401(client: AsyncClient, method: str, url: str, body: Any) -> None:
    assert (await client.request(method, url, json=body)).status_code == 401


@pytest.mark.parametrize(("method", "url", "body"), ROUTES)
async def test_student_gets_403(signed_in: AsyncClient, method: str, url: str, body: Any) -> None:
    assert (await signed_in.request(method, url, json=body)).status_code == 403


# --- list ---


async def test_list_has_every_seeded_number_unverified(admin_client: AsyncClient) -> None:
    rows = (await admin_client.get(URL)).json()

    assert {row["slug"] for row in rows} >= {"911", "811", "dal-security"}
    assert all(set(row) == ADMIN_FIELDS for row in rows)
    # Seeded numbers wait for an admin to check them (Q13).
    assert {row["last_verified_at"] for row in rows} == {None}


async def test_list_follows_the_page_sections(admin_client: AsyncClient) -> None:
    sections = [row["section"] for row in (await admin_client.get(URL)).json()]

    order = ["emergency", "campus_security", "mental_health", "health", "police"]
    assert sections == sorted(sections, key=order.index)


async def test_list_names_the_school_of_a_campus_row(admin_client: AsyncClient) -> None:
    rows = {row["slug"]: row for row in (await admin_client.get(URL)).json()}

    assert rows["dal-security"]["school_short_name"] == "DAL"
    assert rows["911"]["school_short_name"] is None


async def test_list_filters_by_section(admin_client: AsyncClient) -> None:
    rows = (await admin_client.get(URL, params={"section": "health"})).json()

    assert rows
    assert {row["section"] for row in rows} == {"health"}


async def test_list_filters_by_school(admin_client: AsyncClient) -> None:
    dal = (await school_ids(admin_client))["DAL"]

    rows = (await admin_client.get(URL, params={"school_id": dal})).json()

    assert rows
    assert {row["school_id"] for row in rows} == {dal}


async def test_list_includes_turned_off_numbers(admin_client: AsyncClient) -> None:
    created = await create(admin_client)
    await admin_client.patch(f"{URL}/{created['id']}/active", json={"is_active": False})

    rows = {row["id"]: row for row in (await admin_client.get(URL)).json()}

    assert rows[created["id"]]["is_active"] is False


# --- add (AC1, AC2, AC3) ---


async def test_new_number_is_verified_and_stamped(admin_client: AsyncClient) -> None:
    created = await create(admin_client)

    assert set(created) == ADMIN_FIELDS
    assert created["name"] == "Campus counselling"
    assert created["is_active"] is True
    assert created["last_verified_at"] is not None
    assert created["updated_at"] is not None
    assert created["updated_by_email"] is not None


async def test_new_number_can_belong_to_one_school(admin_client: AsyncClient) -> None:
    smu = (await school_ids(admin_client))["SMU"]

    created = await create(admin_client, section="campus_security", school_id=smu)

    assert created["school_id"] == smu
    assert created["school_short_name"] == "SMU"


async def test_same_name_twice_gets_two_slugs(admin_client: AsyncClient) -> None:
    first = await create(admin_client)
    second = await create(admin_client)

    assert first["slug"] != second["slug"]


async def test_three_digit_numbers_are_accepted(admin_client: AsyncClient) -> None:
    assert (await create(admin_client, phone="988"))["phone"] == "988"


@pytest.mark.parametrize(
    "fields",
    [
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 256},
        {"phone": "12"},
        {"phone": "call us"},
        {"phone": "9" * 31},
        {"section": "fire"},
        {"school_id": 9999},
    ],
)
async def test_bad_numbers_are_refused(admin_client: AsyncClient, fields: dict[str, Any]) -> None:
    assert (await admin_client.post(URL, json=BODY | fields)).status_code == 422


# --- edit (AC1, AC3) ---


async def test_edit_changes_the_number_and_keeps_the_verified_date(
    admin_client: AsyncClient,
) -> None:
    created = await create(admin_client)

    response = await admin_client.put(
        f"{URL}/{created['id']}", json=BODY | {"phone": "902-555-0199"}
    )

    assert response.status_code == 200
    assert response.json()["phone"] == "902-555-0199"
    assert response.json()["last_verified_at"] == created["last_verified_at"]


async def test_save_and_mark_verified_stamps_a_seeded_number(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    seeded_911 = await db.scalar(select(EmergencyContact).where(EmergencyContact.slug == "911"))
    body = BODY | {"section": "emergency", "name": "Police, Fire, Ambulance", "phone": "911"}

    response = await admin_client.put(f"{URL}/{seeded_911.id}", json=body | {"mark_verified": True})

    assert response.json()["last_verified_at"] is not None


async def test_edit_of_a_missing_number_gets_404(admin_client: AsyncClient) -> None:
    assert (await admin_client.put(f"{URL}/9999", json=BODY)).status_code == 404


async def test_edit_refuses_an_unknown_school(admin_client: AsyncClient) -> None:
    created = await create(admin_client)

    response = await admin_client.put(f"{URL}/{created['id']}", json=BODY | {"school_id": 9999})

    assert response.status_code == 422


async def test_turning_off_a_missing_number_gets_404(admin_client: AsyncClient) -> None:
    response = await admin_client.patch(f"{URL}/9999/active", json={"is_active": False})

    assert response.status_code == 404


# --- the student page follows (AC4) ---


async def test_new_halifax_wide_number_shows_on_the_page(admin_client: AsyncClient) -> None:
    await create(admin_client, phone="902-555-0123")

    assert "902-555-0123" in await page_phones(admin_client)


@pytest.mark.parametrize(("student_school", "shown"), [("SMU", True), ("DAL", False)])
async def test_new_campus_number_shows_only_to_that_school(
    admin_client: AsyncClient, student_school: str, shown: bool
) -> None:
    smu = (await school_ids(admin_client))["SMU"]
    await create(admin_client, section="campus_security", school_id=smu, phone="902-555-0177")
    await complete_onboarding(admin_client, student_school, international=False)

    assert ("902-555-0177" in await page_phones(admin_client)) is shown


async def test_edited_number_shows_on_the_page(admin_client: AsyncClient) -> None:
    created = await create(admin_client)

    await admin_client.put(f"{URL}/{created['id']}", json=BODY | {"phone": "902-555-0145"})

    assert "902-555-0145" in await page_phones(admin_client)


async def test_turned_off_number_leaves_the_page_and_comes_back(admin_client: AsyncClient) -> None:
    created = await create(admin_client, phone="902-555-0166")
    toggle = f"{URL}/{created['id']}/active"

    await admin_client.patch(toggle, json={"is_active": False})
    assert "902-555-0166" not in await page_phones(admin_client)

    await admin_client.patch(toggle, json={"is_active": True})
    assert "902-555-0166" in await page_phones(admin_client)


# --- the seed keeps admin edits ---


async def test_reseeding_keeps_a_number_an_admin_saved(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    seeded_811 = await db.scalar(select(EmergencyContact).where(EmergencyContact.slug == "811"))
    body = BODY | {"section": "health", "name": "HealthLink", "phone": "902-555-0811"}
    await admin_client.put(f"{URL}/{seeded_811.id}", json=body)

    # The API container reseeds on every start (SEED_ON_START).
    await load_all(db)
    await db.commit()

    assert "902-555-0811" in await page_phones(admin_client)
