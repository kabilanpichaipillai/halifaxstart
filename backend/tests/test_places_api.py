"""GET /api/v1/places/{id}: the page an Ask source chip opens (#57; contract httpPlacesApi.js)."""

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place
from tests.helpers import SERVICE_CANADA

PLACES = "/api/v1/places"


async def add_place(db: AsyncSession, **changes: object) -> Place:
    place = Place(**{**SERVICE_CANADA, **changes})
    db.add(place)
    await db.commit()
    return place


async def test_place_page_has_the_contract_fields(signed_in: AsyncClient, db: AsyncSession) -> None:
    place = await add_place(db, website="https://example.org/sc", typical_wait_minutes=45)

    response = await signed_in.get(f"{PLACES}/{place.id}")

    assert response.status_code == 200, response.text
    assert response.json() == {
        "id": place.id,
        "name": "Service Canada Centre",
        "address": "1 Test Street, Halifax, NS",
        "phone": "902-555-0170",
        "website": "https://example.org/sc",
        "typical_wait_minutes": 45,
        "operating_hours": SERVICE_CANADA["operating_hours"],
        "holiday_closures": [{"date": "2026-12-25", "name": "Christmas Day"}],
    }


async def test_unset_hours_come_back_empty(signed_in: AsyncClient, db: AsyncSession) -> None:
    place = await add_place(db, operating_hours=None, holiday_closures=None, phone=None)

    body = (await signed_in.get(f"{PLACES}/{place.id}")).json()

    assert (body["operating_hours"], body["holiday_closures"], body["phone"]) == ({}, [], None)


async def test_inactive_place_is_not_found(signed_in: AsyncClient, db: AsyncSession) -> None:
    place = await add_place(db, is_active=False)

    assert (await signed_in.get(f"{PLACES}/{place.id}")).status_code == 404


# Ids are integers: an unknown number is a 404, a slug (the mock's key) a 422.
@pytest.mark.parametrize(
    ("place_id", "expected"), [("99999", 404), ("service-canada-halifax", 422)]
)
async def test_unknown_place_is_refused(
    signed_in: AsyncClient, place_id: str, expected: int
) -> None:
    assert (await signed_in.get(f"{PLACES}/{place_id}")).status_code == expected


async def test_place_page_needs_sign_in(client: AsyncClient, db: AsyncSession) -> None:
    place = await add_place(db)

    assert (await client.get(f"{PLACES}/{place.id}")).status_code == 401
