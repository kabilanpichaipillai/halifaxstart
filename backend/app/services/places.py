"""Places (offices, PRD Q10): the single source of truth for addresses and hours."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place
from app.schemas.places import PlaceDetail


class PlaceNotFound(Exception):
    """No such place, or an admin deactivated it."""


async def active_place(db: AsyncSession, place_id: int | None) -> Place | None:
    place = await db.get(Place, place_id) if place_id is not None else None
    return place if place is not None and place.is_active else None


def place_detail(place: Place) -> PlaceDetail:
    return PlaceDetail(
        id=place.id,
        name=place.name,
        address=place.address,
        phone=place.phone,
        website=place.website,
        typical_wait_minutes=place.typical_wait_minutes,
        operating_hours=place.operating_hours or {},
        holiday_closures=place.holiday_closures or [],
    )


async def get_place(db: AsyncSession, place_id: int) -> PlaceDetail:
    """#57: the page an Ask source chip opens."""
    place = await active_place(db, place_id)
    if place is None:
        raise PlaceNotFound
    return place_detail(place)
