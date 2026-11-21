"""#114: sign-up through an organisation invite and the "Org" badge."""

import hashlib
import secrets
from datetime import timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.clock import utcnow
from app.main import app
from app.models.organisations import Organisation, OrganisationInvite, OrganisationMember
from app.models.schools import School
from app.models.user import User
from tests.conftest import Outbox
from tests.helpers import VALID_PASSWORD

SIGNUP = "/api/v1/auth/signup"
CHECK = "/api/v1/auth/invite/check"
ME = "/api/v1/auth/me"
INVITES = "/api/v1/admin/organisations/{}/invites"
GENERIC = "This invitation is invalid or has expired"


async def add_org(session_factory: async_sessionmaker[AsyncSession]) -> int:
    async with session_factory() as session:
        school = School(name="Test College", short_name="TST", is_active=True)
        session.add(school)
        await session.flush()
        org = Organisation(name="Alpha Union", school_id=school.id, type="student_union")
        session.add(org)
        await session.commit()
        return org.id


async def add_invite(
    session_factory: async_sessionmaker[AsyncSession],
    org_id: int,
    email: str = "invited@dal.ca",
    *,
    expires_in: timedelta = timedelta(days=7),
    used: bool = False,
) -> str:
    """Arrange an invite directly in the database; returns the raw token from the "email"."""
    token = secrets.token_urlsafe(32)
    async with session_factory() as session:
        session.add(
            OrganisationInvite(
                organisation_id=org_id,
                email=email,
                token_hash=hashlib.sha256(token.encode()).hexdigest(),
                expires_at=utcnow() + expires_in,
                accepted_at=utcnow() if used else None,
            )
        )
        await session.commit()
    return token


def join(client: AsyncClient, token: str | None, email: str = "invited@dal.ca"):
    body = {"email": email, "password": VALID_PASSWORD, "confirmPassword": VALID_PASSWORD}
    if token is not None:
        body["invite"] = token
    return client.post(SIGNUP, json=body)


async def invite_state(
    session_factory: async_sessionmaker[AsyncSession],
) -> OrganisationInvite:
    async with session_factory() as session:
        return (await session.execute(select(OrganisationInvite))).scalar_one()


async def test_check_says_who_invited_and_for_which_email(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    token = await add_invite(session_factory, await add_org(session_factory))

    response = await client.post(CHECK, json={"token": token})

    assert response.status_code == 200
    assert response.json() == {"organisation_name": "Alpha Union", "email": "invited@dal.ca"}


async def test_check_does_not_use_the_link_up(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    token = await add_invite(session_factory, await add_org(session_factory))

    await client.post(CHECK, json={"token": token})
    await client.post(CHECK, json={"token": token})

    assert (await invite_state(session_factory)).accepted_at is None


@pytest.mark.parametrize("case", ["unknown", "expired", "used"])
async def test_check_refuses_a_bad_link_with_one_generic_message(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], case: str
) -> None:
    org_id = await add_org(session_factory)
    token = {
        "unknown": "not-a-real-token",
        "expired": await add_invite(session_factory, org_id, expires_in=timedelta(seconds=-1)),
        "used": await add_invite(session_factory, org_id, used=True),
    }[case]

    response = await client.post(CHECK, json={"token": token})

    assert response.status_code == 400
    assert response.json()["detail"] == GENERIC


async def test_signup_with_invite_joins_the_organisation_and_uses_the_link(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], db: AsyncSession
) -> None:
    org_id = await add_org(session_factory)
    token = await add_invite(session_factory, org_id)

    response = await join(client, token)

    assert response.status_code == 201
    assert response.json()["organisation_name"] == "Alpha Union"
    member = (await db.execute(select(OrganisationMember))).scalar_one()
    assert member.organisation_id == org_id
    assert (await invite_state(session_factory)).accepted_at is not None


async def test_profile_shows_the_organisation_after_sign_up(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    token = await add_invite(session_factory, await add_org(session_factory))
    await join(client, token)

    response = await client.get(ME)

    assert response.status_code == 200
    assert response.json()["organisation_name"] == "Alpha Union"


async def test_sign_up_without_an_invite_has_no_organisation(client: AsyncClient) -> None:
    response = await join(client, None)

    assert response.status_code == 201
    assert response.json()["organisation_name"] is None
    assert (await client.get(ME)).json()["organisation_name"] is None


async def test_email_match_ignores_capitals_and_spaces(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    token = await add_invite(session_factory, await add_org(session_factory), " Invited@Dal.CA ")

    response = await join(client, token, email="invited@dal.ca")

    assert response.status_code == 201


async def test_another_email_cannot_use_the_link(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], db: AsyncSession
) -> None:
    token = await add_invite(session_factory, await add_org(session_factory))

    response = await join(client, token, email="someone.else@dal.ca")

    assert response.status_code == 400
    assert response.json()["detail"] == GENERIC
    assert await db.scalar(select(func.count()).select_from(User)) == 0
    assert (await invite_state(session_factory)).accepted_at is None


async def test_a_link_works_only_once(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], db: AsyncSession
) -> None:
    token = await add_invite(session_factory, await add_org(session_factory))
    assert (await join(client, token)).status_code == 201

    again = await join(client, token)

    assert again.status_code == 400
    assert await db.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.parametrize("case", ["unknown", "expired"])
async def test_signup_refuses_unknown_and_expired_links(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    db: AsyncSession,
    case: str,
) -> None:
    org_id = await add_org(session_factory)
    token = (
        "not-a-real-token"
        if case == "unknown"
        else await add_invite(session_factory, org_id, expires_in=timedelta(days=-1))
    )

    response = await join(client, token)

    assert response.status_code == 400
    assert response.json()["detail"] == GENERIC
    assert await db.scalar(select(func.count()).select_from(User)) == 0


@pytest.fixture
async def admin_client(
    signed_in: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> AsyncClient:
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()
    return signed_in


async def test_admin_invite_emails_the_link_and_it_works_end_to_end(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], outbox: Outbox
) -> None:
    org_id = await add_org(session_factory)

    response = await admin_client.post(INVITES.format(org_id), json={"email": "new.member@dal.ca"})

    assert response.status_code == 201
    invite_url = response.json()["invite_url"]
    assert invite_url.startswith("http://localhost:5173/signup?invite=")
    message = outbox.messages[-1]
    assert message.to == "new.member@dal.ca"
    assert "Alpha Union" in message.subject
    assert invite_url in message.body
    assert "7 days" in message.body

    token = invite_url.split("invite=")[1]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as other:
        joined = await join(other, token, email="new.member@dal.ca")
    assert joined.status_code == 201
    assert joined.json()["organisation_name"] == "Alpha Union"


async def test_invite_is_still_created_when_the_email_cannot_be_sent(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], outbox: Outbox
) -> None:
    org_id = await add_org(session_factory)
    outbox.fail = True

    response = await admin_client.post(INVITES.format(org_id), json={"email": "new@dal.ca"})

    assert response.status_code == 201
    assert response.json()["invite_url"]
