"""Load the seed data into DATABASE_URL: `python -m app.seed` (after `alembic upgrade head`)."""

import asyncio

from app.core.db import SessionLocal, engine
from app.seed.loader import load_all


async def main() -> None:
    async with SessionLocal() as db:
        counts = await load_all(db)
    await engine.dispose()
    for table, count in counts.items():
        print(f"{table}: {count} rows")


if __name__ == "__main__":
    asyncio.run(main())
