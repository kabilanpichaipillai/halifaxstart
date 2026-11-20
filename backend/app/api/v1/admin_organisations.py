"""#114: admin Organisations endpoints. List, create, edit and invite a member."""

import hashlib
import secrets
from datetime import UTC, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.core.clock import utcnow
from app.core.db import get_db
from app.models.organisations import Organisation, OrganisationInvite
from app.models.schools import School
from app.models.user import User
from app.schemas.organisations import (
    InviteIn,
    InviteOut,
    OrganisationAdminOut,
    OrganisationIn,
)
from app.services.email import (
    EmailSender,
    get_email_sender,
    invite_link,
    send_organisation_invite_email,
)

router = APIRouter(prefix="/admin/organisations", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]
Sender = Annotated[EmailSender, Depends(get_email_sender)]

INVITE_DAYS = 7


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


def stamp(org: Organisation, admin: User) -> None:
    """Every admin save records who changed the organisation and when."""
    org.updated_at = utcnow()
    org.updated_by = admin.id


async def get_org(db: AsyncSession, org_id: int) -> Organisation:
    org = await db.get(Organisation, org_id)
    if org is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organisation not found")
    return org


async def get_school(db: AsyncSession, school_id: int) -> School:
    school = await db.get(School, school_id)
    if school is None:
        raise HTTPException(422, "Choose a school")
    return school


async def check_name_free(
    db: AsyncSession, school_id: int, name: str, own_id: int | None = None
) -> None:
    query = select(Organisation.id).where(
        Organisation.school_id == school_id, func.lower(Organisation.name) == name.lower()
    )
    if own_id is not None:
        query = query.where(Organisation.id != own_id)
    if (await db.execute(query)).first() is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "That school already has an organisation with this name",
        )


@router.get("", response_model=list[OrganisationAdminOut])
async def list_organisations(admin: AdminUser, db: Db) -> list[OrganisationAdminOut]:
    """Every organisation with its school and who last changed it."""
    rows = await db.execute(
        select(Organisation, School.name, User.email)
        .join(School, Organisation.school_id == School.id)
        .outerjoin(User, Organisation.updated_by == User.id)
        .order_by(Organisation.name)
    )
    return [to_out(org, school_name, email) for org, school_name, email in rows.all()]


@router.post("", response_model=OrganisationAdminOut, status_code=status.HTTP_201_CREATED)
async def create_organisation(
    body: OrganisationIn, admin: AdminUser, db: Db
) -> OrganisationAdminOut:
    school = await get_school(db, body.school_id)
    await check_name_free(db, school.id, body.name)
    org = Organisation(
        name=body.name,
        school_id=school.id,
        type=body.type,
        is_verified=bool(body.is_verified),
    )
    stamp(org, admin)
    db.add(org)
    await db.commit()
    return to_out(org, school.name, admin.email)


@router.put("/{org_id}", response_model=OrganisationAdminOut)
async def update_organisation(
    org_id: int, body: OrganisationIn, admin: AdminUser, db: Db
) -> OrganisationAdminOut:
    org = await get_org(db, org_id)
    school = await get_school(db, body.school_id)
    await check_name_free(db, school.id, body.name, org_id)
    org.name = body.name
    org.school_id = school.id
    org.type = body.type
    if body.is_verified is not None:
        org.is_verified = body.is_verified
    stamp(org, admin)
    await db.commit()
    return to_out(org, school.name, admin.email)


@router.post("/{org_id}/invites", response_model=InviteOut, status_code=status.HTTP_201_CREATED)
async def create_invite(
    org_id: int,
    body: InviteIn,
    admin: AdminUser,
    db: Db,
    background_tasks: BackgroundTasks,
    sender: Sender,
) -> InviteOut:
    """A sign-up link tied to the organisation, valid for seven days.

    The link is emailed to the invited person and also shown to the admin. The raw token is
    shown once, in this response. Only its hash is stored.
    """
    org = await get_org(db, org_id)
    token = secrets.token_urlsafe(32)
    expires_at = utcnow() + timedelta(days=INVITE_DAYS)
    db.add(
        OrganisationInvite(
            organisation_id=org.id,
            email=body.email,
            token_hash=hashlib.sha256(token.encode()).hexdigest(),
            expires_at=expires_at,
        )
    )
    await db.commit()
    background_tasks.add_task(
        send_organisation_invite_email, sender, body.email, org.name, token, INVITE_DAYS
    )
    return InviteOut(
        email=body.email,
        invite_url=invite_link(token),
        expires_at=expires_at.replace(tzinfo=UTC),
    )
