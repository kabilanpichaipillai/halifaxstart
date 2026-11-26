"""App settings an admin can change without a deploy (A11; first used by #52's daily limit)."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AppSetting, User


async def get_setting(db: AsyncSession, key: str) -> str | None:
    row = await db.get(AppSetting, key)
    return row.value if row else None


async def get_positive_int(db: AsyncSession, key: str, default: int) -> int:
    """The saved whole number, or `default` when none is saved or it isn't a positive one."""
    stored = (await get_setting(db, key)) or ""
    return int(stored) if stored.isdigit() and int(stored) > 0 else default


async def save_setting(db: AsyncSession, key: str, value: str, admin: User) -> None:
    """Creates or replaces the value, recording which admin saved it."""
    row = await db.get(AppSetting, key)
    if row is None:
        row = AppSetting(setting_key=key)
        db.add(row)
    row.value = value
    row.updated_by = admin.id
    await db.commit()
