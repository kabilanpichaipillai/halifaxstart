"""#202: slugs for rows admins create (tasks, places, emergency contacts). One copy, so every
admin area names its rows the same way, and the seed loader (which matches rows by slug) never
takes over a row an admin made."""

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

# Every slug column is String(100).
SLUG_MAX = 100
# Room kept for "-2", "-3"... up to "-9999" when the name is already taken.
SUFFIX_ROOM = 5


def slugify(text: str, fallback: str = "") -> str:
    """Lower-case letters and numbers joined by dashes, short enough to take a number."""
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[: SLUG_MAX - SUFFIX_ROOM].strip("-") or fallback


async def free_slug(db: AsyncSession, column: InstrumentedAttribute[str], base: str) -> str:
    """`base`, or `base-2`, `base-3`... the first one no row in `column`'s table uses."""
    taken = set(await db.scalars(select(column).where(column.like(f"{base}%"))))
    slug, number = base, 1
    while slug in taken:
        number += 1
        slug = f"{base}-{number}"
    return slug


async def unique_slug(
    db: AsyncSession, column: InstrumentedAttribute[str], text: str, fallback: str = ""
) -> str | None:
    """A slug from `text` that no row in `column`'s table uses yet."""
    # None when `text` has no letters or numbers and there is no fallback.
    base = slugify(text, fallback)
    return await free_slug(db, column, base) if base else None
