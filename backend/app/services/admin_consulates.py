"""#64 (A4): admins add, edit and turn off consulates.

The student page (app.services.emergency) reads the same rows, so a save shows there at once.
"""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.models import Consulate, User
from app.schemas.admin_consulates import ConsulateAdminOut, ConsulateCreate, ConsulateIn


class ConsulateNotFound(Exception):
    """No consulate with that id (404)."""


class CountryTaken(Exception):
    """The country already has a consulate, on or off (409)."""


def _to_out(consulate: Consulate, email: str | None) -> ConsulateAdminOut:
    out = ConsulateAdminOut.model_validate(consulate)
    out.updated_by_email = email
    return out


async def _load(db: AsyncSession, consulate_id: int) -> Consulate:
    consulate = await db.get(Consulate, consulate_id)
    if consulate is None:
        raise ConsulateNotFound
    return consulate


async def _is_listed(db: AsyncSession, country_code: str) -> bool:
    found = await db.scalar(select(Consulate.id).where(Consulate.country_code == country_code))
    return found is not None


def _stamp(consulate: Consulate, admin: User, verified: bool) -> None:
    """Every admin save records who changed the consulate and when."""
    now = utcnow()
    consulate.updated_at = now
    consulate.updated_by = admin.id
    if verified:
        consulate.last_verified_at = now


async def list_consulates(db: AsyncSession) -> list[ConsulateAdminOut]:
    """Every consulate by country name, turned off ones included."""
    rows = await db.execute(
        select(Consulate, User.email)
        .outerjoin(User, Consulate.updated_by == User.id)
        .order_by(Consulate.country_name)
    )
    return [_to_out(consulate, email) for consulate, email in rows]


async def create_consulate(
    db: AsyncSession, data: ConsulateCreate, admin: User
) -> ConsulateAdminOut:
    """AC1: an admin typing the details in has just checked them, so it starts verified."""
    if await _is_listed(db, data.country_code):
        raise CountryTaken
    consulate = Consulate(**data.model_dump(exclude={"mark_verified"}), is_active=True)
    _stamp(consulate, admin, verified=True)
    db.add(consulate)
    try:
        await db.commit()
    except IntegrityError as error:
        # Another admin added the same country between the check and this save.
        await db.rollback()
        raise CountryTaken from error
    return _to_out(consulate, admin.email)


async def update_consulate(
    db: AsyncSession, consulate_id: int, data: ConsulateIn, admin: User
) -> ConsulateAdminOut:
    """AC2: plain Save keeps the verified date; Save & Mark Verified sets it to now."""
    consulate = await _load(db, consulate_id)
    for field, value in data.model_dump(exclude={"mark_verified"}).items():
        setattr(consulate, field, value)
    _stamp(consulate, admin, verified=data.mark_verified)
    await db.commit()
    return _to_out(consulate, admin.email)


async def set_active(
    db: AsyncSession, consulate_id: int, is_active: bool, admin: User
) -> ConsulateAdminOut:
    """Turned off rather than deleted, so a consulate can come back with its details."""
    consulate = await _load(db, consulate_id)
    consulate.is_active = is_active
    _stamp(consulate, admin, verified=False)
    await db.commit()
    return _to_out(consulate, admin.email)
