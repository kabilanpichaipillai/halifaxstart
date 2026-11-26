"""#185/#186 (#62): a student's three email switches, from the settings page or an email link."""

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import NotificationSettings, StudentProfile, User
from app.schemas.notifications import EmailType, NotificationSwitches, NotificationSwitchesUpdate


class InvalidUnsubscribeLink(Exception):
    """No student has this unsubscribe token."""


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


async def unsubscribe(db: AsyncSession, token: str, email_type: EmailType) -> None:
    """#186: turn off one email type for the student this token belongs to, without sign-in."""
    by_token = NotificationSettings.unsubscribe_token == token
    row = await db.scalar(select(NotificationSettings).where(by_token))
    if row is None:
        raise InvalidUnsubscribeLink
    setattr(row, email_type, False)
    await db.commit()


async def unsubscribe_tokens(db: AsyncSession, user_ids: set[int]) -> dict[int, str]:
    """#186: each student's token for email links, saving a settings row (all on) if missing."""
    if not user_ids:
        return {}
    query = select(NotificationSettings).where(NotificationSettings.user_id.in_(user_ids))
    rows = {row.user_id: row for row in await db.scalars(query)}
    for user_id in user_ids - rows.keys():
        rows[user_id] = NotificationSettings(user_id=user_id)
        db.add(rows[user_id])
    # The token default is filled in on flush.
    await db.flush()
    tokens = {user_id: row.unsubscribe_token for user_id, row in rows.items()}
    await db.commit()
    return tokens


async def students_to_email(
    db: AsyncSession, email_type: EmailType
) -> list[tuple[User, StudentProfile]]:
    """Verified, onboarded students with this email type's switch on (#60, #187)."""
    verified = User.email_verified_at.is_not(None)
    onboarded = StudentProfile.onboarding_completed_at.is_not(None)
    # No settings row means every switch is on.
    switch_on = or_(
        NotificationSettings.user_id.is_(None), getattr(NotificationSettings, email_type)
    )
    query = select(User, StudentProfile).join(StudentProfile, StudentProfile.user_id == User.id)
    query = query.outerjoin(NotificationSettings, NotificationSettings.user_id == User.id)
    rows = await db.execute(query.where(verified, onboarded, switch_on).order_by(User.id))
    return [(user, profile) for user, profile in rows]
