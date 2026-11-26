"""#185 (#62): read and change a student's three email switches."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import NotificationSettings, User
from app.schemas.notifications import NotificationSwitches, NotificationSwitchesUpdate

# No settings row means every switch is on (#60 reads it the same way).
ALL_ON = NotificationSwitches(deadline_reminders=True, next_step_emails=True, weekly_summary=True)


def _out(row: NotificationSettings) -> NotificationSwitches:
    return NotificationSwitches.model_validate(row, from_attributes=True)


async def get_switches(db: AsyncSession, user: User) -> NotificationSwitches:
    row = await db.get(NotificationSettings, user.id)
    return _out(row) if row else ALL_ON


async def update_switches(
    db: AsyncSession, user: User, changes: NotificationSwitchesUpdate
) -> NotificationSwitches:
    """Saves only the switches sent; the row (and its unsubscribe token) is made on first save."""
    values = changes.model_dump(exclude_unset=True)
    if not values:
        return await get_switches(db, user)
    row = await db.get(NotificationSettings, user.id)
    if row is None:
        row = NotificationSettings(user_id=user.id)
        db.add(row)
    for name, on in values.items():
        setattr(row, name, on)
    await db.commit()
    return _out(row)
