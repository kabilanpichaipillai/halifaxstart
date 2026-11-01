"""#160: admin Schools endpoints. List, create, update and turn on or off."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.core.clock import utcnow
from app.core.db import get_db
from app.models.schools import School
from app.models.user import User
from app.schemas.schools import SchoolActiveIn, SchoolAdminOut, SchoolIn

router = APIRouter(prefix="/admin/schools", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]


def to_out(school: School, email: str | None) -> SchoolAdminOut:
    out = SchoolAdminOut.model_validate(school)
    out.updated_by_email = email
    return out


def stamp(school: School, admin: User) -> None:
    """Every admin save records who changed the school and when."""
    school.updated_at = utcnow()
    school.updated_by = admin.id


async def get_school(db: AsyncSession, school_id: int) -> School:
    school = await db.get(School, school_id)
    if school is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "School not found")
    return school


async def check_short_name_free(
    db: AsyncSession, short_name: str, own_id: int | None = None
) -> None:
    query = select(School.id).where(func.lower(School.short_name) == short_name.lower())
    if own_id is not None:
        query = query.where(School.id != own_id)
    if (await db.execute(query)).first() is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "That short name is already used")


@router.get("", response_model=list[SchoolAdminOut])
async def list_all_schools(admin: AdminUser, db: Db) -> list[SchoolAdminOut]:
    """Every school, active or not, with who last changed it."""
    rows = await db.execute(
        select(School, User.email)
        .outerjoin(User, School.updated_by == User.id)
        .order_by(School.name)
    )
    return [to_out(school, email) for school, email in rows.all()]


@router.post("", response_model=SchoolAdminOut, status_code=status.HTTP_201_CREATED)
async def create_school(body: SchoolIn, admin: AdminUser, db: Db) -> SchoolAdminOut:
    await check_short_name_free(db, body.short_name)
    school = School(
        name=body.name,
        short_name=body.short_name,
        city=body.city,
        website=body.website,
        includes_transit_pass=body.includes_transit_pass,
        is_active=True,
    )
    stamp(school, admin)
    db.add(school)
    await db.commit()
    return to_out(school, admin.email)


@router.put("/{school_id}", response_model=SchoolAdminOut)
async def update_school(school_id: int, body: SchoolIn, admin: AdminUser, db: Db) -> SchoolAdminOut:
    school = await get_school(db, school_id)
    await check_short_name_free(db, body.short_name, school_id)
    school.name = body.name
    school.short_name = body.short_name
    school.city = body.city
    school.website = body.website
    school.includes_transit_pass = body.includes_transit_pass
    if body.is_active is not None:
        school.is_active = body.is_active
    stamp(school, admin)
    await db.commit()
    return to_out(school, admin.email)


@router.patch("/{school_id}/active", response_model=SchoolAdminOut)
async def set_school_active(
    school_id: int, body: SchoolActiveIn, admin: AdminUser, db: Db
) -> SchoolAdminOut:
    school = await get_school(db, school_id)
    school.is_active = body.is_active
    stamp(school, admin)
    await db.commit()
    return to_out(school, admin.email)
