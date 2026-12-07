"""#184 (A2): admins add, edit and turn off Places, and tasks keep following them."""

from datetime import datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import Place, School, Task
from app.seed.loader import load_all, load_places, load_schools, read_seed
from tests.helpers import complete_onboarding

URL = "/api/v1/admin/places"
TASKS_URL = "/api/v1/admin/tasks"
WEEKDAY = [{"opens": "08:30", "closes": "16:00"}]
HOURS = {
    "mon": WEEKDAY,
    "tue": WEEKDAY,
    "wed": WEEKDAY,
    "thu": WEEKDAY,
    "fri": WEEKDAY,
    "sat": [],
    "sun": [],
}
DETAILS = {
    "name": "Halifax Test Clinic",
    "type": "clinic",
    "address": "1 Test Street, Halifax, NS B3J 1A1",
    "phone": "902-555-0100",
    "website": "https://example.org/clinic",
    "operating_hours": HOURS,
    "holiday_closures": [{"date": "2026-12-25", "name": "Christmas Day"}],
    "typical_wait_minutes": 30,
    "school_ids": [],
    "notes": "Bring a health card",
}
TYPES = [
    "service_canada",
    "access_nova_scotia",
    "bank",
    "clinic",
    "school_office",
    "tax_clinic",
    "campus",
    "grocery",
    "pharmacy",
    "other",
]
ROUTES = [
    ("GET", URL, None),
    ("POST", URL, DETAILS),
    ("PUT", f"{URL}/1", DETAILS),
    ("PATCH", f"{URL}/1/active", {"is_active": False}),
]
VERIFIED_BEFORE = datetime(2026, 1, 2, 3, 4, 5)
TASK = {
    "title": "Visit the clinic",
    "short_description": "Go there",
    "category": "health",
    "priority_group": "do_soon",
}


@pytest.fixture
async def add_place(session_factory: async_sessionmaker[AsyncSession]):
    async def add(**changes) -> int:
        async with session_factory() as session:
            place = Place(
                **{
                    "slug": "existing-office",
                    "name": "Existing Office",
                    "type": "clinic",
                    "address": "2 Test Street, Halifax, NS",
                    "operating_hours": HOURS,
                    "holiday_closures": [],
                    "is_active": True,
                    **changes,
                }
            )
            session.add(place)
            await session.commit()
            return place.id

    return add


@pytest.fixture
async def add_task(session_factory: async_sessionmaker[AsyncSession]):
    async def add(place_id: int | None) -> int:
        async with session_factory() as session:
            task = Task(
                slug="visit-the-office",
                title="Visit the office",
                short_description="Go there",
                category="health",
                priority_group="do_soon",
                place_id=place_id,
            )
            session.add(task)
            await session.commit()
            return task.id

    return add


async def stored(db: AsyncSession, place_id: int) -> Place | None:
    """The row as it is in the database now, not as this session last saw it."""
    return await db.scalar(
        select(Place).where(Place.id == place_id).execution_options(populate_existing=True)
    )


async def place_count(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(Place))


# --- only admins ---


@pytest.mark.parametrize(("method", "url", "body"), ROUTES)
async def test_no_sign_in_gets_401(
    client: AsyncClient, method: str, url: str, body: dict | None
) -> None:
    response = await client.request(method, url, json=body)

    assert response.status_code == 401


@pytest.mark.parametrize(("method", "url", "body"), ROUTES)
async def test_student_gets_403(
    signed_in: AsyncClient, method: str, url: str, body: dict | None
) -> None:
    response = await signed_in.request(method, url, json=body)

    assert response.status_code == 403


# --- list ---


async def test_list_has_every_place_by_name_turned_off_ones_too(
    admin_client: AsyncClient, add_place
) -> None:
    await add_place(slug="zeta", name="Zeta Office", address="3 Z Street")
    await add_place(slug="alpha", name="Alpha Office", address="4 A Street", is_active=False)

    response = await admin_client.get(URL)

    assert response.status_code == 200
    assert [(row["name"], row["is_active"]) for row in response.json()] == [
        ("Alpha Office", False),
        ("Zeta Office", True),
    ]
    assert response.json()[0]["updated_by_email"] is None


# --- add ---


async def test_add_saves_the_place_as_verified_and_stamps_who_and_when(
    admin_client: AsyncClient,
) -> None:
    response = await admin_client.post(URL, json=DETAILS)

    assert response.status_code == 201
    body = response.json()
    assert {key: body[key] for key in DETAILS} == DETAILS
    assert body["is_active"] is True
    assert body["slug"] == "halifax-test-clinic"
    assert body["updated_by_email"] == "student@dal.ca"
    # An admin typing the details in has just checked them.
    assert body["updated_at"] is not None
    assert body["last_verified_at"] == body["updated_at"]


@pytest.mark.parametrize("place_type", TYPES)
async def test_add_accepts_each_of_the_ten_types(
    admin_client: AsyncClient, place_type: str
) -> None:
    response = await admin_client.post(URL, json={**DETAILS, "type": place_type})

    assert response.status_code == 201
    assert response.json()["type"] == place_type


async def test_add_tidies_spaces_and_blank_optional_fields(admin_client: AsyncClient) -> None:
    body = {**DETAILS, "name": " Tidy Clinic ", "phone": " ", "website": "", "notes": "  "}

    response = await admin_client.post(URL, json=body)

    assert response.status_code == 201
    saved = response.json()
    assert saved["name"] == "Tidy Clinic"
    assert (saved["phone"], saved["website"], saved["notes"]) == (None, None, None)


async def test_two_places_with_the_same_name_get_different_slugs(
    admin_client: AsyncClient,
) -> None:
    first = await admin_client.post(URL, json=DETAILS)
    second = await admin_client.post(URL, json={**DETAILS, "address": "9 Other Street"})

    assert (first.status_code, second.status_code) == (201, 201)
    assert second.json()["slug"] == "halifax-test-clinic-2"


async def test_add_refuses_the_same_name_and_address_in_any_case(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await admin_client.post(URL, json=DETAILS)

    response = await admin_client.post(
        URL, json={**DETAILS, "name": "HALIFAX TEST CLINIC", "address": DETAILS["address"].lower()}
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "A place with that name and address already exists"
    assert await place_count(db) == 1


BAD_DETAILS = [
    {"name": "   "},
    {"name": "x" * 256},
    {"type": "hospital"},
    {"type": ""},
    {"address": "  "},
    {"address": "x" * 256},
    {"phone": "12"},
    {"phone": "call us"},
    {"phone": "6" * 31},
    {"website": "http://example.org"},
    {"website": "javascript:alert(1)"},
    {"website": "https://"},
    {"notes": "x" * 2001},
    {"typical_wait_minutes": -1},
    {"school_ids": [999]},
    {"unknown_field": "x"},
    {"operating_hours": {**HOURS, "mon": [{"opens": "17:00", "closes": "09:00"}]}},
    {"operating_hours": {**HOURS, "mon": [{"opens": "09:00", "closes": "09:00"}]}},
    {"operating_hours": {**HOURS, "mon": [{"opens": "25:00", "closes": "26:00"}]}},
    {"operating_hours": {**HOURS, "mon": [{"opens": "9", "closes": "16:00"}]}},
    {"operating_hours": {**HOURS, "xyz": []}},
    {
        "operating_hours": {
            **HOURS,
            "tue": [{"opens": "08:00", "closes": "12:00"}, {"opens": "11:00", "closes": "13:00"}],
        }
    },
    {"holiday_closures": [{"date": "2026-02-30", "name": "Not a day"}]},
    {"holiday_closures": [{"date": "2026-12-25", "name": " "}]},
    {
        "holiday_closures": [
            {"date": "2026-12-25", "name": "Christmas Day"},
            {"date": "2026-12-25", "name": "Again"},
        ]
    },
]


@pytest.mark.parametrize("changes", BAD_DETAILS)
async def test_add_refuses_bad_details_and_saves_nothing(
    admin_client: AsyncClient, db: AsyncSession, changes: dict
) -> None:
    response = await admin_client.post(URL, json={**DETAILS, **changes})

    assert response.status_code == 422
    assert await place_count(db) == 0


@pytest.mark.parametrize(
    "changes",
    [
        {"name": "x" * 255},
        {"address": "x" * 255},
        {"phone": "911"},
        {"phone": "+1 (902) 555-0100"},
        {"phone": None, "website": None, "notes": None, "typical_wait_minutes": None},
        {"notes": "x" * 2000},
        {"typical_wait_minutes": 0},
        {"operating_hours": {}},
        {"holiday_closures": []},
    ],
)
async def test_add_accepts_details_up_to_the_limits(
    admin_client: AsyncClient, changes: dict
) -> None:
    response = await admin_client.post(URL, json={**DETAILS, **changes})

    assert response.status_code == 201


# --- opening hours and holidays ---


async def test_opening_hours_are_set_for_each_day_and_a_day_can_be_split_or_closed(
    admin_client: AsyncClient,
) -> None:
    hours = {
        "mon": [{"opens": "09:00", "closes": "17:00"}],
        "tue": [{"opens": "08:00", "closes": "12:00"}, {"opens": "13:00", "closes": "16:30"}],
        "wed": [],
        "thu": [{"opens": "10:00", "closes": "14:00"}],
        "fri": [{"opens": "08:30", "closes": "16:00"}],
        "sat": [{"opens": "09:00", "closes": "12:00"}],
        "sun": [],
    }

    response = await admin_client.post(URL, json={**DETAILS, "operating_hours": hours})

    assert response.status_code == 201
    assert response.json()["operating_hours"] == hours


async def test_a_day_left_out_is_closed(admin_client: AsyncClient) -> None:
    response = await admin_client.post(URL, json={**DETAILS, "operating_hours": {"mon": WEEKDAY}})

    assert response.status_code == 201
    hours = response.json()["operating_hours"]
    assert hours["mon"] == WEEKDAY
    assert all(hours[day] == [] for day in ("tue", "wed", "thu", "fri", "sat", "sun"))


async def test_holidays_are_saved_earliest_first(admin_client: AsyncClient) -> None:
    closures = [
        {"date": "2027-01-01", "name": "New Year's Day"},
        {"date": "2026-11-11", "name": "Remembrance Day"},
        {"date": "2026-12-25", "name": "Christmas Day"},
    ]

    response = await admin_client.post(URL, json={**DETAILS, "holiday_closures": closures})

    assert response.status_code == 201
    assert [row["date"] for row in response.json()["holiday_closures"]] == [
        "2026-11-11",
        "2026-12-25",
        "2027-01-01",
    ]


# --- schools ---


async def test_a_place_can_be_assigned_to_schools_and_cleared(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await load_schools(db)
    await db.commit()
    school_ids = sorted(await db.scalars(select(School.id)))[:2]

    added = await admin_client.post(URL, json={**DETAILS, "school_ids": school_ids})
    cleared = await admin_client.put(
        f"{URL}/{added.json()['id']}", json={**DETAILS, "school_ids": []}
    )

    assert added.json()["school_ids"] == school_ids
    assert cleared.json()["school_ids"] == []


# --- edit ---


async def test_edit_changes_the_details_and_stamps_who_and_when(
    admin_client: AsyncClient, add_place
) -> None:
    place_id = await add_place()
    changed = {**DETAILS, "name": "Renamed Office", "phone": "902-555-0199", "notes": None}

    response = await admin_client.put(f"{URL}/{place_id}", json=changed)

    assert response.status_code == 200
    body = response.json()
    assert {key: body[key] for key in changed} == changed
    assert body["slug"] == "existing-office"
    assert body["updated_by_email"] == "student@dal.ca"
    assert body["updated_at"] is not None


async def test_edit_refuses_bad_details(admin_client: AsyncClient, add_place) -> None:
    place_id = await add_place()

    response = await admin_client.put(f"{URL}/{place_id}", json={**DETAILS, "phone": "12"})

    assert response.status_code == 422


async def test_edit_refuses_the_name_and_address_of_another_place_but_not_its_own(
    admin_client: AsyncClient, add_place
) -> None:
    await add_place(slug="other", name=DETAILS["name"], address=DETAILS["address"])
    place_id = await add_place()

    clash = await admin_client.put(f"{URL}/{place_id}", json=DETAILS)
    own = await admin_client.put(
        f"{URL}/{place_id}",
        json={**DETAILS, "name": "Existing Office", "address": "2 Test Street, Halifax, NS"},
    )

    assert clash.status_code == 409
    assert clash.json()["detail"] == "A place with that name and address already exists"
    assert own.status_code == 200


async def test_plain_save_keeps_the_verified_date(
    admin_client: AsyncClient, add_place, db: AsyncSession
) -> None:
    place_id = await add_place(last_verified_at=VERIFIED_BEFORE)

    await admin_client.put(f"{URL}/{place_id}", json=DETAILS)

    place = await stored(db, place_id)
    assert place.updated_at is not None
    assert place.last_verified_at == VERIFIED_BEFORE


async def test_save_and_mark_verified_sets_the_verified_date(
    admin_client: AsyncClient, add_place, db: AsyncSession
) -> None:
    place_id = await add_place(last_verified_at=VERIFIED_BEFORE)

    await admin_client.put(f"{URL}/{place_id}", json={**DETAILS, "mark_verified": True})

    place = await stored(db, place_id)
    assert place.last_verified_at == place.updated_at
    assert place.last_verified_at > VERIFIED_BEFORE


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [("PUT", "999", DETAILS), ("PATCH", "999/active", {"is_active": True})],
)
async def test_unknown_place_gets_404(
    admin_client: AsyncClient, method: str, path: str, body: dict
) -> None:
    response = await admin_client.request(method, f"{URL}/{path}", json=body)

    assert response.status_code == 404
    assert response.json()["detail"] == "Place not found"


# --- turn off and on, never delete ---


async def test_a_place_is_turned_off_and_on_and_stays_in_the_list(
    admin_client: AsyncClient, add_place
) -> None:
    place_id = await add_place()

    off = await admin_client.patch(f"{URL}/{place_id}/active", json={"is_active": False})
    listed = await admin_client.get(URL)
    on = await admin_client.patch(f"{URL}/{place_id}/active", json={"is_active": True})

    assert off.json()["is_active"] is False
    assert off.json()["updated_by_email"] == "student@dal.ca"
    assert [row["id"] for row in listed.json()] == [place_id]
    assert on.json()["is_active"] is True


async def test_turning_off_needs_a_real_true_or_false(admin_client: AsyncClient, add_place) -> None:
    place_id = await add_place()

    response = await admin_client.patch(f"{URL}/{place_id}/active", json={"is_active": "yes"})

    assert response.status_code == 422


async def test_there_is_no_way_to_delete_a_place(admin_client: AsyncClient, add_place) -> None:
    place_id = await add_place()

    response = await admin_client.delete(f"{URL}/{place_id}")

    assert response.status_code == 405


# --- tasks follow the Place ---


async def test_editing_the_hours_changes_what_a_linked_task_shows(
    admin_client: AsyncClient, db: AsyncSession, add_place, add_task
) -> None:
    place_id = await add_place()
    task_id = await add_task(place_id)
    await load_schools(db)
    await db.commit()
    await complete_onboarding(admin_client, "DAL", international=True, home_country="BW")
    new_hours = {**HOURS, "mon": [{"opens": "10:00", "closes": "14:00"}]}

    before = (await admin_client.get(f"/api/v1/checklist/tasks/{task_id}")).json()["place"]
    await admin_client.put(f"{URL}/{place_id}", json={**DETAILS, "operating_hours": new_hours})
    after = (await admin_client.get(f"/api/v1/checklist/tasks/{task_id}")).json()["place"]

    assert before["operating_hours"] == HOURS
    assert after["operating_hours"] == new_hours
    assert after["name"] == DETAILS["name"]


async def test_turning_a_place_off_keeps_the_task_linked_to_it(
    admin_client: AsyncClient, db: AsyncSession, add_place, add_task
) -> None:
    place_id = await add_place()
    task_id = await add_task(place_id)

    await admin_client.patch(f"{URL}/{place_id}/active", json={"is_active": False})

    task = await db.scalar(
        select(Task).where(Task.id == task_id).execution_options(populate_existing=True)
    )
    assert task.place_id == place_id


async def test_a_task_can_be_linked_to_an_active_place(
    admin_client: AsyncClient, add_place
) -> None:
    place_id = await add_place()

    response = await admin_client.post(TASKS_URL, json={**TASK, "place_id": place_id})

    assert response.status_code == 201
    assert response.json()["place_id"] == place_id


async def test_a_task_cannot_be_newly_linked_to_a_turned_off_place(
    admin_client: AsyncClient, add_place
) -> None:
    place_id = await add_place(is_active=False)

    response = await admin_client.post(TASKS_URL, json={**TASK, "place_id": place_id})

    assert response.status_code == 422
    assert response.json()["detail"] == "The place is turned off"


async def test_a_task_already_linked_keeps_a_place_that_was_turned_off(
    admin_client: AsyncClient, add_place, add_task
) -> None:
    place_id = await add_place()
    task_id = await add_task(place_id)
    await admin_client.patch(f"{URL}/{place_id}/active", json={"is_active": False})

    response = await admin_client.put(
        f"{TASKS_URL}/{task_id}",
        json={**TASK, "title": "Visit the office again", "place_id": place_id},
    )

    assert response.status_code == 200
    assert response.json()["place_id"] == place_id


# --- reseeding on every API start must not undo an admin's work ---


async def test_seeded_places_use_one_of_the_ten_types() -> None:
    from app.schemas.admin_places import PLACE_TYPES

    assert {row["type"] for row in read_seed("places.json")} <= set(PLACE_TYPES)


async def test_reseeding_keeps_an_admin_edit(admin_client: AsyncClient, db: AsyncSession) -> None:
    await load_all(db)
    seeded = await db.scalar(select(Place).where(Place.slug == "service-canada-halifax"))
    await admin_client.put(f"{URL}/{seeded.id}", json=DETAILS)

    await load_all(db)

    assert (await stored(db, seeded.id)).name == DETAILS["name"]


async def test_reseeding_still_updates_rows_no_admin_has_saved(db: AsyncSession) -> None:
    await load_all(db)
    seeded = await db.scalar(select(Place).where(Place.slug == "service-canada-halifax"))
    seeded.phone = "000-000-0000"
    await db.commit()

    await load_places(db)
    await db.commit()

    row = next(r for r in read_seed("places.json") if r["slug"] == "service-canada-halifax")
    assert (await stored(db, seeded.id)).phone == row["phone"]


async def test_an_edit_naming_an_unknown_school_is_refused(
    admin_client: AsyncClient, add_place
) -> None:
    place_id = await add_place()

    response = await admin_client.put(f"{URL}/{place_id}", json={**DETAILS, "school_ids": [999]})

    assert response.status_code == 422
    assert response.json()["detail"] == "A school does not exist"
