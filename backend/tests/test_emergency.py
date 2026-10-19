from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmergencyContact
from app.seed.loader import load_all, upsert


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

    assert await db.scalar(select(func.count()).select_from(EmergencyContact)) == 4


async def test_upsert_updates_existing_rows_by_natural_key(db: AsyncSession) -> None:
    row = {"slug": "811", "section": "health", "name": "Nurse Line", "phone": "811"}
    await upsert(db, EmergencyContact, "slug", [row])
    await upsert(db, EmergencyContact, "slug", [{**row, "name": "HealthLink 811"}])
    await db.commit()

    rows = (await db.scalars(select(EmergencyContact))).all()
    assert [(r.slug, r.name) for r in rows] == [("811", "HealthLink 811")]
