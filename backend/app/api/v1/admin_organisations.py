"""#114: admin Organisations endpoints. List, create, edit and invite a member."""

from collections.abc import Awaitable
from datetime import UTC
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.background_email import Mailer
from app.api.deps import AdminUser
from app.api.v1.errors import unprocessable
from app.core.db import get_db
from app.schemas.organisations import (
    InviteIn,
    InviteOut,
    OrganisationAdminOut,
    OrganisationIn,
)
from app.services import admin_organisations as service
from app.services.email import invite_link, send_organisation_invite_email

router = APIRouter(prefix="/admin/organisations", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]
T = TypeVar("T")


async def _http_errors(call: Awaitable[T]) -> T:
    try:
        return await call
    except service.OrganisationNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organisation not found") from None
    except service.UnknownSchool as error:
        raise unprocessable(error) from None
    except service.NameTaken:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "That school already has an organisation with this name",
        ) from None


@router.get("", response_model=list[OrganisationAdminOut])
async def list_organisations(admin: AdminUser, db: Db) -> list[OrganisationAdminOut]:
    """Every organisation with its school and who last changed it."""
    return await service.list_organisations(db)


@router.post("", response_model=OrganisationAdminOut, status_code=status.HTTP_201_CREATED)
async def create_organisation(
    body: OrganisationIn, admin: AdminUser, db: Db
) -> OrganisationAdminOut:
    return await _http_errors(service.create_organisation(db, body, admin))


@router.put("/{org_id}", response_model=OrganisationAdminOut)
async def update_organisation(
    org_id: int, body: OrganisationIn, admin: AdminUser, db: Db
) -> OrganisationAdminOut:
    return await _http_errors(service.update_organisation(db, org_id, body, admin))


@router.post("/{org_id}/invites", response_model=InviteOut, status_code=status.HTTP_201_CREATED)
async def create_invite(
    org_id: int,
    body: InviteIn,
    admin: AdminUser,
    db: Db,
    mailer: Mailer,
) -> InviteOut:
    """A sign-up link tied to the organisation, valid for seven days.

    The link is emailed to the invited person and also shown to the admin. The raw token is
    shown once, in this response. Only its hash is stored.
    """
    invite = await _http_errors(service.create_invite(db, org_id, body.email))
    mailer.send(
        send_organisation_invite_email,
        body.email,
        invite.organisation_name,
        invite.token,
        service.INVITE_DAYS,
    )
    return InviteOut(
        email=body.email,
        invite_url=invite_link(invite.token),
        expires_at=invite.expires_at.replace(tzinfo=UTC),
    )
