"""#177: "sign this student out everywhere", shared by Reset password (#9) and Google sign-in on
an unverified account (#10) instead of each writing the same update."""

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.models import User
from app.services.sessions import (
    InvalidRefreshTokenError,
    revoke_all_sessions,
    rotate_session,
    start_session,
)


async def account(db: AsyncSession, email: str) -> User:
    user = User(email=email, password_hash="x")
    db.add(user)
    await db.flush()
    return user


async def test_every_session_of_the_student_stops_working(db: AsyncSession) -> None:
    student = await account(db, "student@dal.ca")
    phone = await start_session(db, student, remember_me=True)
    laptop = await start_session(db, student, remember_me=False)

    await revoke_all_sessions(db, student.id, utcnow())
    await db.commit()

    for session in (phone, laptop):
        with pytest.raises(InvalidRefreshTokenError):
            await rotate_session(db, session.refresh_token)


async def test_other_students_stay_signed_in(db: AsyncSession) -> None:
    student = await account(db, "student@dal.ca")
    other = await account(db, "other@dal.ca")
    theirs = await start_session(db, other, remember_me=False)

    await revoke_all_sessions(db, student.id, utcnow())
    await db.commit()

    assert (await rotate_session(db, theirs.refresh_token)).user.id == other.id
