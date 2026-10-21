from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmailToken, User
from tests.conftest import Outbox
from tests.helpers import age_tokens, sign_up, token_from, verify

INVALID = "This link is invalid or expired"


async def test_link_verifies_the_account(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)

    response = await verify(client, token_from(outbox.messages[0]))

    assert response.status_code == 200
    assert response.json()["email"] == "student@dal.ca"
    assert response.json()["is_verified"] is True
    user = await db.scalar(select(User))
    assert user.email_verified_at is not None


async def test_link_works_only_once(client: AsyncClient, outbox: Outbox) -> None:
    await sign_up(client)
    token = token_from(outbox.messages[0])
    await verify(client, token)

    response = await verify(client, token)

    assert response.status_code == 400
    assert response.json()["detail"] == INVALID


async def test_link_is_valid_for_24_hours(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)

    record = await db.scalar(select(EmailToken))
    assert record.expires_at - record.created_at == timedelta(hours=24)

    await age_tokens(db, timedelta(hours=23, minutes=59))
    assert (await verify(client, token_from(outbox.messages[0]))).status_code == 200


async def test_link_older_than_24_hours_fails(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)
    await age_tokens(db, timedelta(hours=24, seconds=1))

    response = await verify(client, token_from(outbox.messages[0]))

    assert response.status_code == 400
    assert response.json()["detail"] == INVALID
    assert (await db.scalar(select(User))).email_verified_at is None


@pytest.mark.parametrize("token", ["unknown-token", "x" * 255])
async def test_unknown_link_fails_with_the_same_message(client: AsyncClient, token: str) -> None:
    response = await verify(client, token)

    assert response.status_code == 400
    assert response.json()["detail"] == INVALID


async def test_empty_token_is_a_validation_error(client: AsyncClient) -> None:
    response = await verify(client, "")

    assert response.status_code == 422


async def test_verify_works_without_being_signed_in(client: AsyncClient, outbox: Outbox) -> None:
    await sign_up(client)
    client.cookies.clear()

    response = await verify(client, token_from(outbox.messages[0]))

    assert response.status_code == 200


async def test_reset_link_cannot_verify_the_account(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)
    token = token_from(outbox.messages[0])
    record = await db.scalar(select(EmailToken))
    record.purpose = "reset"
    await db.commit()

    response = await verify(client, token)

    assert response.status_code == 400
    assert response.json()["detail"] == INVALID
