from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmailVerificationToken
from tests.conftest import Outbox
from tests.helpers import age_tokens, resend, sign_up, token_from, verify

COOLDOWN_PASSED = timedelta(seconds=61)


async def test_resend_requires_sign_in(client: AsyncClient) -> None:
    response = await resend(client)

    assert response.status_code == 401


async def test_resend_rejects_a_bad_access_token(client: AsyncClient) -> None:
    response = await resend(client, headers={"Authorization": "Bearer not-a-jwt"})

    assert response.status_code == 401


async def test_resend_sends_a_new_email(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)
    await age_tokens(db, COOLDOWN_PASSED)

    response = await resend(client)

    assert response.status_code == 202
    assert len(outbox.messages) == 2
    assert outbox.messages[1].to == "student@dal.ca"


async def test_resend_accepts_the_bearer_token_from_signup(
    client: AsyncClient, db: AsyncSession
) -> None:
    access_token = (await sign_up(client)).json()["access_token"]
    client.cookies.clear()
    await age_tokens(db, COOLDOWN_PASSED)

    response = await resend(client, headers={"Authorization": f"Bearer {access_token}"})

    assert response.status_code == 202


async def test_second_resend_within_60_seconds_returns_429(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)
    await age_tokens(db, COOLDOWN_PASSED)

    first = await resend(client)
    second = await resend(client)

    assert first.status_code == 202
    assert second.status_code == 429
    assert 1 <= int(second.headers["Retry-After"]) <= 60
    assert len(outbox.messages) == 2


async def test_resend_right_after_signup_is_rate_limited(
    client: AsyncClient, outbox: Outbox
) -> None:
    await sign_up(client)

    response = await resend(client)

    assert response.status_code == 429
    assert "Retry-After" in response.headers
    assert len(outbox.messages) == 1


async def test_resend_is_allowed_again_after_60_seconds(
    client: AsyncClient, db: AsyncSession
) -> None:
    await sign_up(client)
    await age_tokens(db, COOLDOWN_PASSED)
    assert (await resend(client)).status_code == 202

    await age_tokens(db, COOLDOWN_PASSED)

    assert (await resend(client)).status_code == 202


async def test_new_link_replaces_the_previous_one(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)
    await age_tokens(db, COOLDOWN_PASSED)
    await resend(client)
    old_token = token_from(outbox.messages[0])
    new_token = token_from(outbox.messages[1])

    assert old_token != new_token
    assert (await verify(client, old_token)).status_code == 400
    assert (await verify(client, new_token)).status_code == 200
    assert await db.scalar(select(func.count()).select_from(EmailVerificationToken)) == 1


async def test_resend_after_verifying_returns_409(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)
    await verify(client, token_from(outbox.messages[0]))
    await age_tokens(db, COOLDOWN_PASSED)

    response = await resend(client)

    assert response.status_code == 409
    assert len(outbox.messages) == 1
