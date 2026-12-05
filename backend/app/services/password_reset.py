"""Forgot password and set a new password (#9).

Reset links live in `email_tokens` with purpose "reset". A link works once and expires after
`reset_token_hours`; asking again replaces the earlier link.
"""

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.config import get_settings
from app.core.passwords import hash_password
from app.models import EmailToken, LoginAttempt, User
from app.services.email_tokens import last_sent, link_query, replace_link
from app.services.sessions import revoke_all_sessions

RESET_PURPOSE = "reset"


class InvalidResetTokenError(Exception):
    """Unknown, used, replaced or expired link; all look the same to the caller."""


async def request_password_reset(db: AsyncSession, email: str) -> tuple[User, str] | None:
    """Issue a reset link for `email`, returning the user and raw token (never stored).

    Returns None, and the caller answers exactly as on success, when the email has no account
    or a link was already sent within the cooldown (stops someone flooding an inbox).
    `email` must already be trimmed and lowercased (ForgotPasswordRequest does this).
    """
    # Lock the user row so two simultaneous requests can't both pass the cooldown check.
    user = await db.scalar(select(User).where(User.email == email).with_for_update())
    if user is None:
        return None

    settings = get_settings()
    now = utcnow()
    sent_at = await last_sent(db, user.id, RESET_PURPOSE)
    cooldown = timedelta(seconds=settings.reset_request_cooldown_seconds)
    if sent_at is not None and now - sent_at < cooldown:
        await db.rollback()
        return None

    lifetime = timedelta(hours=settings.reset_token_hours)
    token = await replace_link(db, user.id, RESET_PURPOSE, lifetime, now)
    await db.commit()
    return user, token


async def _usable_token(db: AsyncSession, token: str, *, lock: bool) -> EmailToken:
    query = link_query(token, RESET_PURPOSE)
    record = await db.scalar(query.with_for_update() if lock else query)
    if record is None or not record.is_usable(utcnow()):
        raise InvalidResetTokenError
    return record


async def check_reset_token(db: AsyncSession, token: str) -> None:
    """Raise InvalidResetTokenError unless the link can still be used. Does not use it up."""
    await _usable_token(db, token, lock=False)


async def reset_password(db: AsyncSession, token: str, password: str, ip: str | None) -> User:
    """Set the new password and use up the link.

    Every existing session of the student is revoked, so a browser signed in with the old
    password is signed out; the caller then starts a new session for this browser. A successful
    login attempt is recorded so earlier failures no longer count toward a lockout.
    """
    record = await _usable_token(db, token, lock=True)
    now = utcnow()
    user = await db.get(User, record.user_id)

    record.used_at = now
    user.password_hash = hash_password(password)
    await revoke_all_sessions(db, user.id, now)
    db.add(LoginAttempt(email=user.email, ip=ip, attempted_at=now, succeeded=True))
    await db.commit()
    return user
