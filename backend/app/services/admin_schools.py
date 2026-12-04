"""#160 (A3): admins list, add, edit and turn schools on or off. Every save records who and when.

Moved out of the route handlers (#202) so this follows the same handler → service → model layers
as every other admin area: these functions raise domain errors, never HTTP ones."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.models.schools import School
from app.models.user import User
from app.schemas.schools import SchoolAdminOut, SchoolIn


class SchoolNotFound(LookupError):
    """No school with that id (404)."""


class ShortNameTaken(Exception):
    """Another school already uses the short name, in any case (409)."""


def to_out(school: School, email: str | None) -> SchoolAdminOut:
    out = SchoolAdminOut.model_validate(school)
    out.updated_by_email = email
    return out


def _stamp(school: School, admin: User) -> None:
    """Every admin save records who changed the school and when."""
    school.updated_at = utcnow()
    school.updated_by = admin.id


async def _school(db: AsyncSession, school_id: int) -> School:
    school = await db.get(School, school_id)
    if school is None:
        raise SchoolNotFound
    return school


async def _check_short_name_free(
    db: AsyncSession, short_name: str, own_id: int | None = None
) -> None:
    query = select(School.id).where(func.lower(School.short_name) == short_name.lower())
    if own_id is not None:
        query = query.where(School.id != own_id)
    if (await db.execute(query)).first() is not None:
        raise ShortNameTaken


def _copy(school: School, body: SchoolIn) -> None:
    school.name = body.name
    school.short_name = body.short_name
    school.city = body.city
    school.website = body.website
    school.includes_transit_pass = body.includes_transit_pass


async def list_schools(db: AsyncSession) -> list[SchoolAdminOut]:
    """Every school, active or not, with who last changed it."""
    rows = await db.execute(
        select(School, User.email)
        .outerjoin(User, School.updated_by == User.id)
        .order_by(School.name)
    )
    return [to_out(school, email) for school, email in rows.all()]


async def create_school(db: AsyncSession, body: SchoolIn, admin: User) -> SchoolAdminOut:
    await _check_short_name_free(db, body.short_name)
    school = School(is_active=True)
    _copy(school, body)
    _stamp(school, admin)
    db.add(school)
    await db.commit()
    return to_out(school, admin.email)


async def update_school(
    db: AsyncSession, school_id: int, body: SchoolIn, admin: User
) -> SchoolAdminOut:
    school = await _school(db, school_id)
    await _check_short_name_free(db, body.short_name, school_id)
    _copy(school, body)
    if body.is_active is not None:
        school.is_active = body.is_active
    _stamp(school, admin)
    await db.commit()
    return to_out(school, admin.email)


async def set_school_active(
    db: AsyncSession, school_id: int, is_active: bool, admin: User
) -> SchoolAdminOut:
    school = await _school(db, school_id)
    school.is_active = is_active
    _stamp(school, admin)
    await db.commit()
    return to_out(school, admin.email)
