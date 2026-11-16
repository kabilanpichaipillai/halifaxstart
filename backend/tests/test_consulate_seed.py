"""#64: the consulates seeded for the Emergency page, and its "All consulates" list.

The 15 home countries Group 6 named get the office that serves Nova Scotia (e.g. the U.S.
Consulate General in Halifax, India's Consulate General in Toronto). Every other country with an
embassy or high commission in Canada gets that mission, from Global Affairs Canada's Foreign
Representatives directory. Iran has no mission in Canada, so Mexico takes its place in the
client's list and an Iranian student gets the Government of Canada directory link.
"""

import re

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Consulate
from app.seed.loader import load_all, read_seed
from tests.helpers import complete_onboarding

EMERGENCY = "/api/v1/emergency"

GROUP_6_COUNTRIES = {
    "IN", "CN", "NG", "BD", "PK", "PH", "VN", "NP",
    "US", "GB", "SA", "KR", "FR", "BR", "MX",
}  # fmt: skip
# Offices that serve Nova Scotia, which is not always the embassy in Ottawa.
NOVA_SCOTIA_OFFICES = {
    "US": "Halifax",
    "FR": "Moncton",
    "IN": "Toronto",
    "PK": "Montréal",
    "KR": "Montréal",
    "BR": "Montréal",
    "MX": "Montréal",
}
# Global Affairs Canada lists about 130 resident embassies and high commissions.
MIN_COUNTRIES_WITH_AN_EMBASSY = 120
# A Canadian address ends with the province and postal code, e.g. "Ottawa, ON K1N 5H3".
CANADIAN_ADDRESS = re.compile(r", (AB|BC|MB|NB|NL|NS|ON|PE|QC|SK) [A-Z]\d[A-Z] \d[A-Z]\d$")
REQUIRED_FIELDS = ("country_name", "office_name", "city", "address", "phone", "official_url")
# Column lengths from app/models/consulate.py, so a long value can't fail on MariaDB only.
MAX_LENGTHS = {
    "country_name": 100,
    "office_name": 255,
    "city": 100,
    "address": 255,
    "phone": 30,
    "email": 255,
    "official_url": 500,
}

SEED = read_seed("consulates.json")


@pytest.fixture
async def seeded(db: AsyncSession) -> None:
    await load_all(db)
    await db.commit()


# --- the seed file ---


SEEDED_COUNTRIES = {row["country_code"] for row in SEED}


def test_seed_lists_each_country_once() -> None:
    codes = [row["country_code"] for row in SEED]

    assert len(codes) == len(set(codes)), "a country is listed twice"


def test_seed_has_the_fifteen_countries_group_6_named() -> None:
    assert GROUP_6_COUNTRIES <= SEEDED_COUNTRIES


def test_seed_covers_every_country_with_an_embassy_in_canada() -> None:
    assert len(SEEDED_COUNTRIES) >= MIN_COUNTRIES_WITH_AN_EMBASSY


@pytest.mark.parametrize(("code", "city"), NOVA_SCOTIA_OFFICES.items())
def test_group_6_countries_keep_the_office_that_serves_nova_scotia(code: str, city: str) -> None:
    row = next(row for row in SEED if row["country_code"] == code)

    assert row["city"] == city


def test_iran_is_not_seeded_because_it_has_no_mission_in_canada() -> None:
    assert "IR" not in {row["country_code"] for row in SEED}


@pytest.mark.parametrize("row", SEED, ids=lambda row: row["country_code"])
def test_every_seeded_consulate_has_complete_safe_details(row: dict) -> None:
    assert re.fullmatch(r"[A-Z]{2}", row["country_code"])
    for field in REQUIRED_FIELDS:
        assert row[field].strip(), f"{field} is empty"
    for field, limit in MAX_LENGTHS.items():
        assert len(row.get(field) or "") <= limit, f"{field} is longer than {limit}"
    # The client only links http(s); https everywhere keeps the links safe.
    assert row["official_url"].startswith("https://")
    # A dialable North American number (the client turns it into a tel: link).
    assert re.fullmatch(r"\d{3}-\d{3}-\d{4}", row["phone"])
    assert row.get("email") is None or re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]+", row["email"])
    # Only offices in Canada: a country served from Washington has no embassy here.
    assert CANADIAN_ADDRESS.search(row["address"]), row["address"]


# --- acceptance criteria, through the API ---


async def test_student_from_india_sees_the_indian_consulate(
    seeded: None, signed_in: AsyncClient
) -> None:
    await complete_onboarding(signed_in, "DAL", international=True, home_country="IN")

    body = (await signed_in.get(EMERGENCY)).json()

    assert body["consulate"] == {
        "country_code": "IN",
        "country_name": "India",
        "office_name": "Consulate General of India in Toronto",
        "city": "Toronto",
        "address": "365 Bloor Street East, Suite 700, Toronto, ON M4W 3L4",
        "phone": "416-960-0751",
        "email": "cg.toronto@mea.gov.in",
        "official_url": "https://www.cgitoronto.gov.in/",
    }


# Botswana is covered from Washington; Iran has no mission in Canada since 2012.
@pytest.mark.parametrize("country", ["BW", "IR"])
async def test_student_from_a_country_not_loaded_gets_no_consulate(
    seeded: None, signed_in: AsyncClient, country: str
) -> None:
    await complete_onboarding(signed_in, "DAL", international=True, home_country=country)

    body = (await signed_in.get(EMERGENCY)).json()

    # null tells the client to show the Government of Canada directory link instead.
    assert (body["home_country"], body["consulate"]) == (country, None)


# --- the "all consulates" box: Group 6's 15 by default, every country when searching ---


async def test_box_shows_group_6_countries_by_default(seeded: None, client: AsyncClient) -> None:
    body = (await client.get(EMERGENCY)).json()

    assert body["featured_country_codes"] == sorted(GROUP_6_COUNTRIES)


async def test_every_seeded_consulate_is_sent_by_country_name_so_search_finds_it(
    seeded: None, client: AsyncClient
) -> None:
    body = (await client.get(EMERGENCY)).json()

    names = [c["country_name"] for c in body["consulates"]]
    assert {c["country_code"] for c in body["consulates"]} == SEEDED_COUNTRIES
    assert names == sorted(names)
    assert set(body["consulates"][0]) == {
        "country_code",
        "country_name",
        "office_name",
        "city",
        "address",
        "phone",
        "email",
        "official_url",
    }


async def test_all_consulates_list_leaves_out_inactive_records(
    seeded: None, client: AsyncClient, db: AsyncSession
) -> None:
    brazil = await db.scalar(select(Consulate).where(Consulate.country_code == "BR"))
    brazil.is_active = False
    await db.commit()

    body = (await client.get(EMERGENCY)).json()

    assert "BR" not in {c["country_code"] for c in body["consulates"]}
    assert len(body["consulates"]) == len(SEEDED_COUNTRIES) - 1


async def test_student_from_a_country_outside_the_15_sees_their_consulate(
    seeded: None, signed_in: AsyncClient
) -> None:
    await complete_onboarding(signed_in, "DAL", international=True, home_country="DE")

    body = (await signed_in.get(EMERGENCY)).json()

    assert body["consulate"]["office_name"] == "Embassy of the Federal Republic of Germany"
    assert "DE" not in body["featured_country_codes"]
    assert "DE" in {c["country_code"] for c in body["consulates"]}


async def test_all_consulates_list_is_empty_on_an_empty_database(client: AsyncClient) -> None:
    body = (await client.get(EMERGENCY)).json()

    assert body["consulates"] == []
