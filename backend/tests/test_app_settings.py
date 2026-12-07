"""#52 (task #115): app settings an admin can change without a deploy (A11), starting with the
Ask page's daily question limit."""

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AppSetting, User
from app.services.app_settings import get_setting, save_setting
from app.services.assistant_usage import (
    DAILY_LIMIT_KEY,
    daily_question_limit,
    set_daily_question_limit,
)


async def admin(db: AsyncSession) -> User:
    user = User(email="admin@dal.ca", is_admin=True)
    db.add(user)
    await db.commit()
    return user


async def rows(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(AppSetting))


# --- the settings store ---


async def test_a_setting_never_saved_is_none(db: AsyncSession) -> None:
    assert await get_setting(db, "anything") is None


async def test_saving_records_the_value_who_and_when(db: AsyncSession) -> None:
    by = await admin(db)

    await save_setting(db, "greeting", "hello", by)

    row = await db.get(AppSetting, "greeting")
    assert row is not None
    assert (row.value, row.updated_by) == ("hello", by.id)
    assert row.updated_at is not None
    assert await get_setting(db, "greeting") == "hello"


async def test_saving_again_replaces_the_value_in_the_same_row(db: AsyncSession) -> None:
    by = await admin(db)

    await save_setting(db, "greeting", "hello", by)
    await save_setting(db, "greeting", "hi", by)

    assert await get_setting(db, "greeting") == "hi"
    assert await rows(db) == 1


# --- the daily question limit ---


async def test_the_limit_is_the_configured_default_until_an_admin_sets_one(
    db: AsyncSession,
) -> None:
    assert await daily_question_limit(db) == 30


async def test_an_admin_set_limit_is_used(db: AsyncSession) -> None:
    await set_daily_question_limit(db, 12, await admin(db))

    assert await daily_question_limit(db) == 12
    assert await get_setting(db, DAILY_LIMIT_KEY) == "12"


@pytest.mark.parametrize("stored", ["", "abc", "0", "-3", "2.5"])
async def test_a_stored_value_that_isnt_a_positive_whole_number_falls_back_to_30(
    db: AsyncSession, stored: str
) -> None:
    db.add(AppSetting(setting_key=DAILY_LIMIT_KEY, value=stored))
    await db.commit()

    assert await daily_question_limit(db) == 30
