"""#64 (A4): admins add, edit and turn off consulates, and the Emergency page follows."""

from datetime import datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import Consulate, User
from app.seed.loader import load_all, load_consulates, load_schools, read_seed
from app.services import admin_consulates as service
from app.services.emergency import ALL_CONSULATES_BOX_COUNTRIES
from tests.helpers import complete_onboarding

URL = "/api/v1/admin/consulates"
EMERGENCY = "/api/v1/emergency"
DETAILS = {
    "office_name": "Embassy of Testland",
    "city": "Ottawa",
    "address": "1 Test Street, Ottawa, ON K1A 0A1",
    "phone": "613-555-0150",
    "email": "consular@example.org",
    "official_url": "https://example.org/testland",
}
# Botswana is not in the seed, so adding it never collides with a seeded row.
BOTSWANA = {"country_code": "BW", "country_name": "Botswana", **DETAILS}
ROUTES = [
    ("GET", URL, None),
    ("POST", URL, BOTSWANA),
    ("PUT", f"{URL}/1", DETAILS),
    ("PATCH", f"{URL}/1/active", {"is_active": False}),
]
VERIFIED_BEFORE = datetime(2026, 1, 2, 3, 4, 5)


@pytest.fixture
async def admin_client(
    signed_in: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> AsyncClient:
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()
    return signed_in


@pytest.fixture
async def add_consulate(session_factory: async_sessionmaker[AsyncSession]):
    async def add(**changes) -> int:
        async with session_factory() as session:
            consulate = Consulate(**{**BOTSWANA, "is_active": True, **changes})
            session.add(consulate)
            await session.commit()
            return consulate.id

    return add


@pytest.fixture
async def from_botswana(admin_client: AsyncClient, db: AsyncSession) -> AsyncClient:
    """The admin, also onboarded as a student from Botswana, to see the page as one."""
    await load_schools(db)
    await db.commit()
    await complete_onboarding(admin_client, "DAL", international=True, home_country="BW")
    return admin_client


async def stored(db: AsyncSession, country_code: str) -> Consulate | None:
    """The row as it is in the database now, not as this session last saw it."""
    return await db.scalar(
        select(Consulate)
        .where(Consulate.country_code == country_code)
        .execution_options(populate_existing=True)
    )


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


async def test_list_has_every_consulate_by_country_name_turned_off_ones_too(
    admin_client: AsyncClient, add_consulate
) -> None:
    await add_consulate(country_code="ZM", country_name="Zambia")
    await add_consulate(is_active=False)

    response = await admin_client.get(URL)

    assert response.status_code == 200
    rows = [(row["country_name"], row["is_active"]) for row in response.json()]
    assert rows == [("Botswana", False), ("Zambia", True)]
    assert response.json()[0]["updated_by_email"] is None


async def test_ac3_the_15_initial_countries_are_listed_after_seeding(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await load_all(db)

    codes = {row["country_code"] for row in (await admin_client.get(URL)).json()}

    assert len(ALL_CONSULATES_BOX_COUNTRIES) == 15
    assert codes >= ALL_CONSULATES_BOX_COUNTRIES


# --- AC1: add ---


async def test_ac1_add_saves_the_consulate_and_stamps_who_and_when(
    admin_client: AsyncClient,
) -> None:
    response = await admin_client.post(URL, json=BOTSWANA)

    assert response.status_code == 201
    body = response.json()
    assert {key: body[key] for key in BOTSWANA} == BOTSWANA
    assert body["is_active"] is True
    assert body["updated_by_email"] == "student@dal.ca"
    # An admin typing the details in has just checked them.
    assert body["updated_at"] is not None
    assert body["last_verified_at"] == body["updated_at"]


async def test_add_tidies_the_code_spaces_and_a_blank_email(admin_client: AsyncClient) -> None:
    body = {**BOTSWANA, "country_code": " bw ", "city": " Ottawa ", "email": "  "}

    response = await admin_client.post(URL, json=body)

    assert response.status_code == 201
    saved = response.json()
    assert (saved["country_code"], saved["city"], saved["email"]) == ("BW", "Ottawa", None)


@pytest.mark.parametrize("is_active", [True, False])
async def test_add_refuses_a_country_already_listed(
    admin_client: AsyncClient, add_consulate, is_active: bool
) -> None:
    await add_consulate(is_active=is_active)

    response = await admin_client.post(URL, json={**BOTSWANA, "country_code": "bw"})

    assert response.status_code == 409
    assert response.json()["detail"] == "That country already has a consulate"


async def test_add_refuses_a_country_another_admin_adds_at_the_same_moment(
    admin_client: AsyncClient, add_consulate, monkeypatch: pytest.MonkeyPatch
) -> None:
    await add_consulate()

    async def not_seen_yet(*_args) -> bool:
        return False

    # Both saves pass the check; the unique country_code column stops the second one.
    monkeypatch.setattr(service, "_is_listed", not_seen_yet)
    response = await admin_client.post(URL, json=BOTSWANA)

    assert response.status_code == 409


@pytest.mark.parametrize(
    "changes",
    [
        {"country_code": "ZZ"},
        {"country_code": "BWA"},
        {"country_code": ""},
        # Canadian students have no foreign consulate; the page hides the section for them.
        {"country_code": "CA", "country_name": "Canada"},
        {"country_name": " "},
        {"country_name": "x" * 101},
        {"unknown_field": "x"},
    ],
)
async def test_add_refuses_a_bad_country(admin_client: AsyncClient, changes: dict) -> None:
    response = await admin_client.post(URL, json={**BOTSWANA, **changes})

    assert response.status_code == 422


BAD_DETAILS = [
    {"office_name": "   "},
    {"office_name": "x" * 256},
    {"city": ""},
    {"city": "x" * 101},
    {"address": ""},
    {"address": "x" * 256},
    {"phone": ""},
    {"phone": "12"},
    {"phone": "call us"},
    {"phone": "6" * 31},
    {"email": "not-an-email"},
    {"official_url": ""},
    {"official_url": "http://example.org"},
    {"official_url": "javascript:alert(1)"},
    {"official_url": "https://"},
    {"official_url": "https://exa mple.org"},
    {"official_url": "https://example.org/" + "x" * 481},
]


@pytest.mark.parametrize("changes", BAD_DETAILS)
async def test_add_refuses_bad_details(
    admin_client: AsyncClient, db: AsyncSession, changes: dict
) -> None:
    response = await admin_client.post(URL, json={**BOTSWANA, **changes})

    assert response.status_code == 422
    assert await stored(db, "BW") is None


@pytest.mark.parametrize(
    "changes",
    [
        {"office_name": "x" * 255},
        {"city": "x" * 100},
        {"address": "x" * 255},
        {"phone": "911"},
        {"phone": "+1 (613) 555-0150"},
        {"phone": "6" * 30},
        {"email": None},
        {"official_url": "https://example.org/" + "x" * 480},
    ],
)
async def test_add_accepts_details_up_to_the_limits(
    admin_client: AsyncClient, changes: dict
) -> None:
    response = await admin_client.post(URL, json={**BOTSWANA, **changes})

    assert response.status_code == 201


# --- AC2: edit ---


async def test_ac2_edit_changes_the_details_and_stamps_who_and_when(
    admin_client: AsyncClient, add_consulate
) -> None:
    consulate_id = await add_consulate()
    changed = {**DETAILS, "phone": "613-555-0199", "city": "Toronto", "email": None}

    response = await admin_client.put(f"{URL}/{consulate_id}", json=changed)

    assert response.status_code == 200
    body = response.json()
    assert {key: body[key] for key in changed} == changed
    assert body["country_code"] == "BW"
    assert body["updated_by_email"] == "student@dal.ca"
    assert body["updated_at"] is not None


async def test_edit_cannot_move_the_record_to_another_country(
    admin_client: AsyncClient, add_consulate, db: AsyncSession
) -> None:
    consulate_id = await add_consulate()

    response = await admin_client.put(
        f"{URL}/{consulate_id}", json={**DETAILS, "country_code": "ZM"}
    )

    assert response.status_code == 422
    assert await stored(db, "ZM") is None


async def test_edit_refuses_bad_details(admin_client: AsyncClient, add_consulate) -> None:
    consulate_id = await add_consulate()

    response = await admin_client.put(f"{URL}/{consulate_id}", json={**DETAILS, "phone": "12"})

    assert response.status_code == 422


async def test_plain_save_keeps_the_verified_date(
    admin_client: AsyncClient, add_consulate, db: AsyncSession
) -> None:
    consulate_id = await add_consulate(last_verified_at=VERIFIED_BEFORE)

    await admin_client.put(f"{URL}/{consulate_id}", json=DETAILS)

    consulate = await stored(db, "BW")
    assert consulate.updated_at is not None
    assert consulate.last_verified_at == VERIFIED_BEFORE


async def test_save_and_mark_verified_sets_the_verified_date(
    admin_client: AsyncClient, add_consulate, db: AsyncSession
) -> None:
    consulate_id = await add_consulate(last_verified_at=VERIFIED_BEFORE)

    await admin_client.put(f"{URL}/{consulate_id}", json={**DETAILS, "mark_verified": True})

    consulate = await stored(db, "BW")
    assert consulate.last_verified_at == consulate.updated_at
    assert consulate.last_verified_at > VERIFIED_BEFORE


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [("PUT", "999", DETAILS), ("PATCH", "999/active", {"is_active": True})],
)
async def test_unknown_consulate_gets_404(
    admin_client: AsyncClient, method: str, path: str, body: dict
) -> None:
    response = await admin_client.request(method, f"{URL}/{path}", json=body)

    assert response.status_code == 404
    assert response.json()["detail"] == "Consulate not found"


# --- AC4: the student Emergency page follows ---


async def test_ac4_an_added_consulate_shows_on_the_emergency_page(
    from_botswana: AsyncClient,
) -> None:
    before = (await from_botswana.get(EMERGENCY)).json()

    await from_botswana.post(URL, json=BOTSWANA)

    after = (await from_botswana.get(EMERGENCY)).json()
    assert before["consulate"] is None
    assert after["consulate"] == BOTSWANA
    assert BOTSWANA in after["consulates"]


async def test_ac4_an_edit_shows_on_the_emergency_page_at_once(
    from_botswana: AsyncClient, add_consulate
) -> None:
    consulate_id = await add_consulate()

    await from_botswana.put(f"{URL}/{consulate_id}", json={**DETAILS, "phone": "613-555-0199"})

    body = (await from_botswana.get(EMERGENCY)).json()
    assert body["consulate"]["phone"] == "613-555-0199"
    assert [row["phone"] for row in body["consulates"]] == ["613-555-0199"]


async def test_ac4_turning_a_consulate_off_and_on_hides_and_shows_it(
    from_botswana: AsyncClient, add_consulate
) -> None:
    consulate_id = await add_consulate()

    off = await from_botswana.patch(f"{URL}/{consulate_id}/active", json={"is_active": False})
    hidden = (await from_botswana.get(EMERGENCY)).json()
    await from_botswana.patch(f"{URL}/{consulate_id}/active", json={"is_active": True})
    shown = (await from_botswana.get(EMERGENCY)).json()

    assert off.json()["is_active"] is False
    assert (hidden["consulate"], hidden["consulates"]) == (None, [])
    assert shown["consulate"]["country_code"] == "BW"


async def test_browsers_never_reuse_an_old_emergency_response(client: AsyncClient) -> None:
    response = await client.get(EMERGENCY)

    # The client keeps its own copy for offline use, so HTTP caching is not needed for that.
    assert response.headers["cache-control"] == "no-store"


# --- reseeding on every API start must not undo an admin's work ---


async def test_reseeding_keeps_an_admin_edit(admin_client: AsyncClient, db: AsyncSession) -> None:
    await load_all(db)
    india = await stored(db, "IN")
    await admin_client.put(f"{URL}/{india.id}", json=DETAILS)

    await load_all(db)

    assert (await stored(db, "IN")).phone == DETAILS["phone"]


async def test_reseeding_keeps_a_country_an_admin_added(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await admin_client.post(URL, json=BOTSWANA)

    await load_all(db)

    assert (await stored(db, "BW")).office_name == DETAILS["office_name"]


async def test_reseeding_leaves_a_consulate_an_admin_turned_off_turned_off(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    await load_all(db)
    india = await stored(db, "IN")
    await admin_client.patch(f"{URL}/{india.id}/active", json={"is_active": False})

    await load_all(db)

    assert (await stored(db, "IN")).is_active is False


async def test_reseeding_still_updates_rows_no_admin_has_saved(db: AsyncSession) -> None:
    await load_all(db)
    india = await stored(db, "IN")
    india.phone = "000-000-0000"
    await db.commit()

    await load_consulates(db)
    await db.commit()

    seeded = next(row for row in read_seed("consulates.json") if row["country_code"] == "IN")
    assert (await stored(db, "IN")).phone == seeded["phone"]
