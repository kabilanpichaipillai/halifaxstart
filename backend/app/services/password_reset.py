"""Forgot password and set a new password (#9).

Reset links live in `email_tokens` with purpose "reset". A link works once and expires after
`reset_token_hours`; asking again replaces the earlier link.
"""

from datetime import timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.config import get_settings
from app.core.security import generate_url_token, hash_password, hash_token
from app.models import EmailToken, LoginAttempt, RefreshToken, User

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
    last_sent = await db.scalar(
        select(func.max(EmailToken.created_at)).where(
            EmailToken.user_id == user.id, EmailToken.purpose == RESET_PURPOSE
        )
    )
    if last_sent is not None and now - last_sent < timedelta(
        seconds=settings.reset_request_cooldown_seconds
    ):
        await db.rollback()
        return None

    await db.execute(
        delete(EmailToken).where(EmailToken.user_id == user.id, EmailToken.purpose == RESET_PURPOSE)
    )
    token = generate_url_token()
    db.add(
        EmailToken(
            user_id=user.id,
            token_hash=hash_token(token),
            purpose=RESET_PURPOSE,
            expires_at=now + timedelta(hours=settings.reset_token_hours),
            created_at=now,
        )
    )
    await db.commit()
    return user, token


async def _usable_token(db: AsyncSession, token: str, *, lock: bool) -> EmailToken:
    query = select(EmailToken).where(
        EmailToken.token_hash == hash_token(token), EmailToken.purpose == RESET_PURPOSE
    )
    record = await db.scalar(query.with_for_update() if lock else query)
    if record is None or record.used_at is not None or record.expires_at <= utcnow():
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
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.add(LoginAttempt(email=user.email, ip=ip, attempted_at=now, succeeded=True))
    await db.commit()
    return user
