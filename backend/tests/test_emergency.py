from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Consulate, EmergencyContact
from app.seed.loader import load_all, read_seed, upsert
from app.services.emergency import get_emergency_info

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


async def test_emergency_returns_seeded_general_numbers(
    client: AsyncClient, db: AsyncSession
) -> None:
    await load_all(db)

    response = await client.get("/api/v1/emergency")

    assert response.status_code == 200
    body = response.json()
    assert body["school"] is None
    assert body["home_country"] is None
    assert body["consulate"] is None
    assert [(c["section"], c["phone"]) for c in body["contacts"]] == [
        ("emergency", "911"),
        ("mental_health", "888-429-8167"),
        ("health", "811"),
        ("police", "902-490-5020"),
    ]
    assert set(body["contacts"][0]) == {"id", "section", "name", "phone", "last_verified_at"}


async def test_emergency_works_signed_out_on_an_empty_database(client: AsyncClient) -> None:
    response = await client.get("/api/v1/emergency")

    assert response.status_code == 200
    assert response.json()["contacts"] == []


async def test_inactive_contacts_are_hidden(client: AsyncClient, db: AsyncSession) -> None:
    await load_all(db)
    contact = await db.scalar(select(EmergencyContact).where(EmergencyContact.slug == "811"))
    contact.is_active = False
    await db.commit()

    response = await client.get("/api/v1/emergency")

    assert "811" not in [c["phone"] for c in response.json()["contacts"]]


async def test_seed_is_idempotent(db: AsyncSession) -> None:
    await load_all(db)
    await load_all(db)

    count = await db.scalar(select(func.count()).select_from(EmergencyContact))
    assert count == len(read_seed("emergency_contacts.json"))


async def test_upsert_updates_consulates_by_country_code(db: AsyncSession) -> None:
    await upsert(db, Consulate, "country_code", [INDIA])
    await upsert(db, Consulate, "country_code", [{**INDIA, "phone": "613-555-0199"}])
    await db.commit()

    rows = (await db.scalars(select(Consulate))).all()
    assert [(r.country_code, r.phone) for r in rows] == [("IN", "613-555-0199")]


async def test_consulate_for_home_country(db: AsyncSession) -> None:
    await upsert(db, Consulate, "country_code", [INDIA])
    await db.commit()

    info = await get_emergency_info(db, home_country="in")

    assert info.home_country == "in"
    assert info.consulate is not None
    assert info.consulate.office_name == "High Commission of India"
    assert info.consulate.city == "Ottawa"


async def test_no_consulate_for_unknown_or_inactive_country(db: AsyncSession) -> None:
    await upsert(db, Consulate, "country_code", [{**INDIA, "is_active": False}])
    await db.commit()

    assert (await get_emergency_info(db, home_country="IN")).consulate is None
    assert (await get_emergency_info(db, home_country="BR")).consulate is None


async def test_upsert_updates_existing_rows_by_natural_key(db: AsyncSession) -> None:
    row = {"slug": "811", "section": "health", "name": "Nurse Line", "phone": "811"}
    await upsert(db, EmergencyContact, "slug", [row])
    await upsert(db, EmergencyContact, "slug", [{**row, "name": "HealthLink 811"}])
    await db.commit()

    rows = (await db.scalars(select(EmergencyContact))).all()
    assert [(r.slug, r.name) for r in rows] == [("811", "HealthLink 811")]
