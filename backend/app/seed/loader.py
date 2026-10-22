import json
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

# from app.models import Base, Consulate, EmergencyContact
from app.models import Base, Consulate, EmergencyContact, School

DATA_DIR = Path(__file__).parent / "data"


def read_seed(name: str) -> list[dict[str, Any]]:
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


async def upsert(db: AsyncSession, model: type[Base], key: str, rows: list[dict[str, Any]]) -> int:
    """Insert or update each row by its natural key, so running a seed twice changes nothing.

    Done through the ORM rather than MariaDB's ON DUPLICATE KEY UPDATE so the same loader runs
    against the SQLite test database. Rows are never deleted; deactivate them instead.
    """
    if not rows:
        return 0
    column = getattr(model, key)
    result = await db.execute(select(model).where(column.in_([row[key] for row in rows])))
    existing = {getattr(obj, key): obj for obj in result.scalars()}
    for row in rows:
        obj = existing.get(row[key])
        if obj is None:
            db.add(model(**row))
        else:
            for field, value in row.items():
                setattr(obj, field, value)
    return len(rows)


async def load_schools(db: AsyncSession) -> int:
    """#113: the schools students pick in onboarding. Matched on short_name."""
    return await upsert(db, School, "short_name", read_seed("schools.json"))


async def load_emergency_contacts(db: AsyncSession) -> int:
    """#63: the Halifax-wide numbers. Campus rows come with schools (#126)."""
    return await upsert(db, EmergencyContact, "slug", read_seed("emergency_contacts.json"))


async def load_consulates(db: AsyncSession) -> int:
    """#64: empty until Group 6 names the countries and a content owner verifies them (Q13).

    No placeholder details are seeded, because wrong consulate details are worse than the
    Government of Canada directory link the client shows when there is no record.
    """
    return await upsert(db, Consulate, "country_code", read_seed("consulates.json"))


async def load_all(db: AsyncSession) -> dict[str, int]:
    counts = {
        "schools": await load_schools(db),
        "emergency_contacts": await load_emergency_contacts(db),
        "consulates": await load_consulates(db),
    }
    await db.commit()
    return counts
