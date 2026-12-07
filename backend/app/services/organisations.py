"""#114: organisation invitations. A link works once, for one email, for seven days."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.url_tokens import hash_token
from app.models.organisations import Organisation, OrganisationInvite, OrganisationMember
from app.models.user import User


class InvalidInviteError(Exception):
    """Unknown, used, expired or wrong-email link; all look the same to the caller."""


async def get_usable_invite(
    db: AsyncSession, token: str, *, lock: bool = False
) -> OrganisationInvite:
    """The invite for this link, if it has not been used and has not expired."""
    query = select(OrganisationInvite).where(OrganisationInvite.token_hash == hash_token(token))
    if lock:
        # Two people opening the same link at once: only one of them gets to use it.
        query = query.with_for_update()
    invite = await db.scalar(query)
    if invite is None or not invite.is_usable(utcnow()):
        raise InvalidInviteError
    return invite


async def invite_organisation_name(db: AsyncSession, invite: OrganisationInvite) -> str:
    """Who sent the invite, for the sign-up page ("You've been invited by ...")."""
    return await db.scalar(
        select(Organisation.name).where(Organisation.id == invite.organisation_id)
    )


def invite_matches_email(invite: OrganisationInvite, email: str) -> bool:
    """The link is for one address. `email` must already be trimmed and lowercased."""
    return invite.email.strip().lower() == email


def accept_invite(db: AsyncSession, invite: OrganisationInvite, user: User) -> None:
    """Tie the new account to the organisation and use up the link (saved with the sign-up)."""
    db.add(OrganisationMember(user_id=user.id, organisation_id=invite.organisation_id))
    invite.accepted_at = utcnow()


async def organisation_name_for(db: AsyncSession, user_id: int) -> str | None:
    """The organisation the student joined by invite, for the "Org" badge."""
    member_of = OrganisationMember.organisation_id == Organisation.id
    query = select(Organisation.name).join(OrganisationMember, member_of)
    return await db.scalar(query.where(OrganisationMember.user_id == user_id))
