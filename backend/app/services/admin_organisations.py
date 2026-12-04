"""#114 (A3): admins list, add and edit organisations and invite members by email.

Moved out of the route handlers (#202) so this follows the same handler → service → model layers
as every other admin area: these functions raise domain errors, never HTTP ones. The invite
token comes from core.security like every other emailed link, and only its hash is stored."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.security import generate_url_token, hash_token
from app.models.organisations import Organisation, OrganisationInvite
from app.models.schools import School
from app.models.user import User
from app.schemas.organisations import OrganisationAdminOut, OrganisationIn

# An invite link works for a week (#114).
INVITE_DAYS = 7


class OrganisationNotFound(LookupError):
    """No organisation with that id (404)."""


class UnknownSchool(ValueError):
    """The organisation names a school that doesn't exist (422)."""


class NameTaken(Exception):
    """The school already has an organisation with that name, in any case (409)."""


@dataclass(frozen=True)
class NewInvite:
    """A just-created invite. `token` is the raw link token: shown once, never stored."""

    organisation_name: str
    token: str
    expires_at: datetime


def to_out(org: Organisation, school_name: str, email: str | None) -> OrganisationAdminOut:
    return OrganisationAdminOut(
        id=org.id,
        name=org.name,
        school_id=org.school_id,
        school_name=school_name,
        type=org.type,
        is_verified=org.is_verified,
        updated_at=org.updated_at,
        updated_by_email=email,
    )


def _stamp(org: Organisation, admin: User) -> None:
    """Every admin save records who changed the organisation and when."""
    org.updated_at = utcnow()
    org.updated_by = admin.id


async def _organisation(db: AsyncSession, org_id: int) -> Organisation:
    org = await db.get(Organisation, org_id)
    if org is None:
        raise OrganisationNotFound
    return org


async def _school(db: AsyncSession, school_id: int) -> School:
    school = await db.get(School, school_id)
    if school is None:
        raise UnknownSchool("Choose a school")
    return school


async def _check_name_free(
    db: AsyncSession, school_id: int, name: str, own_id: int | None = None
) -> None:
    query = select(Organisation.id).where(
        Organisation.school_id == school_id, func.lower(Organisation.name) == name.lower()
    )
    if own_id is not None:
        query = query.where(Organisation.id != own_id)
    if (await db.execute(query)).first() is not None:
        raise NameTaken


async def list_organisations(db: AsyncSession) -> list[OrganisationAdminOut]:
    """Every organisation with its school and who last changed it."""
    rows = await db.execute(
        select(Organisation, School.name, User.email)
        .join(School, Organisation.school_id == School.id)
        .outerjoin(User, Organisation.updated_by == User.id)
        .order_by(Organisation.name)
    )
    return [to_out(org, school_name, email) for org, school_name, email in rows.all()]


async def create_organisation(
    db: AsyncSession, body: OrganisationIn, admin: User
) -> OrganisationAdminOut:
    school = await _school(db, body.school_id)
    await _check_name_free(db, school.id, body.name)
    org = Organisation(
        name=body.name,
        school_id=school.id,
        type=body.type,
        is_verified=bool(body.is_verified),
    )
    _stamp(org, admin)
    db.add(org)
    await db.commit()
    return to_out(org, school.name, admin.email)


async def update_organisation(
    db: AsyncSession, org_id: int, body: OrganisationIn, admin: User
) -> OrganisationAdminOut:
    org = await _organisation(db, org_id)
    school = await _school(db, body.school_id)
    await _check_name_free(db, school.id, body.name, org_id)
    org.name = body.name
    org.school_id = school.id
    org.type = body.type
    if body.is_verified is not None:
        org.is_verified = body.is_verified
    _stamp(org, admin)
    await db.commit()
    return to_out(org, school.name, admin.email)


async def create_invite(db: AsyncSession, org_id: int, email: str) -> NewInvite:
    """A sign-up link tied to the organisation, valid for INVITE_DAYS. Stores only the hash."""
    org = await _organisation(db, org_id)
    token = generate_url_token()
    expires_at = utcnow() + timedelta(days=INVITE_DAYS)
    db.add(
        OrganisationInvite(
            organisation_id=org.id,
            email=email,
            token_hash=hash_token(token),
            expires_at=expires_at,
        )
    )
    await db.commit()
    return NewInvite(organisation_name=org.name, token=token, expires_at=expires_at)
