"""#56 (A2): admins add, edit and turn off places.

Tasks and the student task page read the same rows (Q10), so a save shows there at once.
"""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.clock import utcnow
from app.models import Place, School, User
from app.schemas.admin_places import PlaceAdminOut, PlaceIn
from app.services.admin_tasks import slugify

SLUG_MAX = 100


class PlaceNotFound(Exception):
    """No place with that id (404)."""


class PlaceDuplicate(Exception):
    """Another place has the same name and address (409)."""


class PlaceRuleError(ValueError):
    """The details break a rule, e.g. an unknown school (422)."""


def to_out(place: Place, email: str | None) -> PlaceAdminOut:
    return PlaceAdminOut(
        id=place.id,
        slug=place.slug,
        name=place.name,
        type=place.type,
        address=place.address,
        phone=place.phone,
        website=place.website,
        operating_hours=place.operating_hours or {},
        holiday_closures=place.holiday_closures or [],
        typical_wait_minutes=place.typical_wait_minutes,
        school_ids=sorted(school.id for school in place.schools),
        notes=place.notes,
        last_verified_at=place.last_verified_at,
        is_active=place.is_active,
        updated_at=place.updated_at,
        updated_by_email=email,
    )


async def _load(db: AsyncSession, place_id: int) -> Place:
    place = await db.scalar(
        select(Place)
        .where(Place.id == place_id)
        .options(selectinload(Place.schools))
        .execution_options(populate_existing=True)
    )
    if place is None:
        raise PlaceNotFound
    return place


async def _check_not_duplicate(db: AsyncSession, data: PlaceIn, own_id: int | None) -> None:
    query = select(Place.id).where(
        func.lower(Place.name) == data.name.lower(),
        func.lower(Place.address) == data.address.lower(),
    )
    if own_id is not None:
        query = query.where(Place.id != own_id)
    if await db.scalar(query.limit(1)) is not None:
        raise PlaceDuplicate


async def _schools(db: AsyncSession, school_ids: list[int]) -> list[School]:
    wanted = set(school_ids)
    if not wanted:
        return []
    schools = list(await db.scalars(select(School).where(School.id.in_(wanted))))
    if len(schools) != len(wanted):
        raise PlaceRuleError("A school does not exist")
    return schools


async def _free_slug(db: AsyncSession, name: str) -> str:
    base = slugify(name)[: SLUG_MAX - 5].strip("-") or "place"
    taken = set(await db.scalars(select(Place.slug).where(Place.slug.like(f"{base}%"))))
    slug, number = base, 1
    while slug in taken:
        number += 1
        slug = f"{base}-{number}"
    return slug


def _stamp(place: Place, admin: User, verified: bool) -> None:
    """Every admin save records who changed the place and when."""
    now = utcnow()
    place.updated_at = now
    place.updated_by = admin.id
    if verified:
        place.last_verified_at = now


def _apply(place: Place, data: PlaceIn, schools: list[School]) -> None:
    place.name = data.name
    place.type = data.type
    place.address = data.address
    place.phone = data.phone
    place.website = data.website
    place.operating_hours = data.operating_hours.as_json()
    place.holiday_closures = [
        {"date": closure.date.isoformat(), "name": closure.name}
        for closure in data.holiday_closures
    ]
    place.typical_wait_minutes = data.typical_wait_minutes
    place.notes = data.notes
    place.schools = schools


async def list_places(db: AsyncSession) -> list[PlaceAdminOut]:
    """Every place by name, turned off ones included."""
    rows = await db.execute(
        select(Place, User.email)
        .outerjoin(User, Place.updated_by == User.id)
        .options(selectinload(Place.schools))
        .order_by(Place.name)
    )
    return [to_out(place, email) for place, email in rows]


async def create_place(db: AsyncSession, data: PlaceIn, admin: User) -> PlaceAdminOut:
    """An admin typing the details in has just checked them, so it starts verified."""
    await _check_not_duplicate(db, data, own_id=None)
    schools = await _schools(db, data.school_ids)
    place = Place(slug=await _free_slug(db, data.name), is_active=True)
    _apply(place, data, schools)
    _stamp(place, admin, verified=True)
    db.add(place)
    await db.commit()
    return to_out(place, admin.email)


async def update_place(
    db: AsyncSession, place_id: int, data: PlaceIn, admin: User
) -> PlaceAdminOut:
    """Plain Save keeps the verified date; Save & Mark Verified sets it to now."""
    place = await _load(db, place_id)
    await _check_not_duplicate(db, data, own_id=place.id)
    schools = await _schools(db, data.school_ids)
    _apply(place, data, schools)
    _stamp(place, admin, verified=data.mark_verified)
    await db.commit()
    return to_out(place, admin.email)


async def set_active(
    db: AsyncSession, place_id: int, is_active: bool, admin: User
) -> PlaceAdminOut:
    """Turned off rather than deleted: tasks keep their link and the place can come back."""
    place = await _load(db, place_id)
    place.is_active = is_active
    _stamp(place, admin, verified=False)
    await db.commit()
    return to_out(place, admin.email)
