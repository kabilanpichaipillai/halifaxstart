from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Consulate, EmergencyContact
from app.seed.loader import load_all, upsert
from tests.helpers import complete_onboarding

EMERGENCY = "/api/v1/emergency"
DAL_SECURITY = "902-494-4109"
GENERAL_PHONES = ["911", "888-429-8167", "811", "902-490-5020"]

INDIA = {
    "country_code": "IN",
    "country_name": "India",
    "office_name": "High Commission of India",
    "city": "Ottawa",
    "address": "1 Test Street, Ottawa, ON",
    "phone": "613-555-0150",
    "email": None,
    "official_url": "https://example.org/india",
}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)
    await upsert(db, Consulate, "country_code", [INDIA])
    await db.commit()


async def emergency(client: AsyncClient) -> dict[str, Any]:
    response = await client.get(EMERGENCY)
    assert response.status_code == 200
    return response.json()


def phones(body: dict[str, Any], section: str | None = None) -> list[str]:
    return [c["phone"] for c in body["contacts"] if section is None or c["section"] == section]


# --- #63: campus rows follow the student's school ---


async def test_dal_student_sees_dal_campus_numbers(signed_in: AsyncClient) -> None:
    await complete_onboarding(signed_in, "DAL", international=False)

    body = await emergency(signed_in)

    assert body["school"] == {"short_name": "DAL", "name": "Dalhousie University"}
    assert phones(body, "campus_security") == [DAL_SECURITY]


async def test_smu_student_does_not_see_dal_numbers(signed_in: AsyncClient) -> None:
    await complete_onboarding(signed_in, "SMU", international=False)

    body = await emergency(signed_in)

    assert body["school"]["short_name"] == "SMU"
    assert DAL_SECURITY not in phones(body)
    assert phones(body, "campus_security") == []


async def test_general_numbers_are_kept_for_every_student(signed_in: AsyncClient) -> None:
    await complete_onboarding(signed_in, "DAL", international=False)

    body = await emergency(signed_in)

    assert set(GENERAL_PHONES) <= set(phones(body))


async def test_signed_out_gets_halifax_wide_numbers_only(client: AsyncClient) -> None:
    body = await emergency(client)

    assert (body["school"], body["home_country"], body["consulate"]) == (None, None, None)
    assert phones(body) == GENERAL_PHONES


async def test_student_without_answers_gets_halifax_wide_numbers_only(
    signed_in: AsyncClient,
) -> None:
    body = await emergency(signed_in)

    assert body["school"] is None
    assert phones(body) == GENERAL_PHONES


async def test_bad_session_cookie_counts_as_signed_out(client: AsyncClient) -> None:
    # The page must always open (#63), so an expired or forged token is never a 401 here.
    client.cookies.set("access_token", "not-a-real-token")

    body = await emergency(client)

    assert phones(body) == GENERAL_PHONES


# --- #64: consulate follows the student's home country ---


async def test_student_from_india_sees_the_indian_consulate(signed_in: AsyncClient) -> None:
    await complete_onboarding(signed_in, "DAL", international=True, home_country="IN")

    body = await emergency(signed_in)

    assert body["home_country"] == "IN"
    assert body["consulate"]["office_name"] == "High Commission of India"


async def test_country_without_a_record_gets_no_consulate(signed_in: AsyncClient) -> None:
    # Botswana: no embassy in Canada (covered from Washington), so nothing is seeded for it (#64).
    await complete_onboarding(signed_in, "DAL", international=True, home_country="BW")

    body = await emergency(signed_in)

    assert (body["home_country"], body["consulate"]) == ("BW", None)


# --- seed ---


async def test_seeded_campus_rows_belong_to_their_school(db: AsyncSession) -> None:
    rows = await db.scalars(
        select(EmergencyContact)
        .where(EmergencyContact.school_id.is_not(None))
        .options(selectinload(EmergencyContact.school))
    )

    assert {(row.phone, row.school.short_name) for row in rows} >= {(DAL_SECURITY, "DAL")}
