"""#177: verification (#6) and reset (#9) links share one store, `email_tokens`. These helpers
issue, find and date a link for one purpose, so the two flows no longer copy the queries."""

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmailToken, User
from app.services.email_tokens import last_sent, link_query, replace_link

NOW = datetime(2026, 12, 4, 12, 0)
HOUR = timedelta(hours=1)


async def user(db: AsyncSession) -> User:
    account = User(email="student@dal.ca", password_hash="x")
    db.add(account)
    await db.flush()
    return account


async def test_a_new_link_replaces_the_earlier_one_of_the_same_purpose(db: AsyncSession) -> None:
    account = await user(db)
    first = await replace_link(db, account.id, "verify", HOUR, NOW)
    reset = await replace_link(db, account.id, "reset", HOUR, NOW)
    second = await replace_link(db, account.id, "verify", HOUR, NOW)
    await db.commit()

    assert await db.scalar(link_query(first, "verify")) is None
    assert await db.scalar(link_query(second, "verify")) is not None
    assert await db.scalar(link_query(reset, "reset")) is not None


async def test_a_link_is_stored_hashed_and_expires_after_its_lifetime(db: AsyncSession) -> None:
    account = await user(db)
    token = await replace_link(db, account.id, "reset", HOUR, NOW)
    await db.commit()

    record = await db.scalar(select(EmailToken))
    assert record.token_hash != token
    assert (record.created_at, record.expires_at) == (NOW, NOW + HOUR)


async def test_a_link_is_found_only_for_its_own_purpose(db: AsyncSession) -> None:
    account = await user(db)
    token = await replace_link(db, account.id, "verify", HOUR, NOW)
    await db.commit()

    assert await db.scalar(link_query(token, "reset")) is None


async def test_last_sent_is_the_newest_link_of_that_purpose(db: AsyncSession) -> None:
    account = await user(db)
    assert await last_sent(db, account.id, "verify") is None

    await replace_link(db, account.id, "verify", HOUR, NOW)
    await replace_link(db, account.id, "reset", HOUR, NOW + HOUR)
    await db.commit()

    assert await last_sent(db, account.id, "verify") == NOW
