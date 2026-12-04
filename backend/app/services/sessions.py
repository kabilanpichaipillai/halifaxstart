"""Log in with email and password, lockout, and refresh-token sessions (#5)."""

import math
from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import cache

from sqlalchemy import ColumnElement, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.config import get_settings
from app.core.security import generate_url_token, hash_password, hash_token, verify_password
from app.models import LoginAttempt, RefreshToken, User


class InvalidCredentialsError(Exception):
    """Unknown email, wrong password or a Google-only account; all look the same to the caller."""


class TooManyAttemptsError(Exception):
    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__(retry_after_seconds)
        self.retry_after_seconds = retry_after_seconds


class InvalidRefreshTokenError(Exception):
    """Unknown, revoked (already rotated or logged out) or expired refresh token."""


@dataclass
class IssuedSession:
    user: User
    refresh_token: str
    remember_me: bool
    expires_at: datetime


@cache
def _dummy_password_hash() -> str:
    return hash_password("timing-equaliser-not-a-password-1")


async def _lockout_retry_after(db: AsyncSession, email: str, now: datetime) -> int | None:
    """Seconds until the email may try again, or None when it is not locked out.

    Counts failures in the last `login_window_minutes`, ignoring any before the latest successful
    log in. Attempts made while locked out are not recorded, so the lockout ends once the oldest
    counted failure leaves the window.
    """
    settings = get_settings()
    window = timedelta(minutes=settings.login_window_minutes)
    since = now - window
    last_success = await db.scalar(
        select(func.max(LoginAttempt.attempted_at)).where(
            LoginAttempt.email == email, LoginAttempt.succeeded.is_(True)
        )
    )
    if last_success is not None and last_success > since:
        since = last_success

    failures = (
        await db.scalars(
            select(LoginAttempt.attempted_at)
            .where(
                LoginAttempt.email == email,
                LoginAttempt.succeeded.is_(False),
                LoginAttempt.attempted_at > since,
            )
            .order_by(LoginAttempt.attempted_at.desc())
            .limit(settings.login_max_failures)
        )
    ).all()
    if len(failures) < settings.login_max_failures:
        return None
    unlock_at = failures[-1] + window
    return max(1, math.ceil((unlock_at - now).total_seconds()))


async def authenticate(db: AsyncSession, email: str, password: str, ip: str | None) -> User:
    """Check the credentials and record the attempt.

    `email` must already be trimmed and lowercased (LoginRequest does this). Unverified students
    can log in. While locked out the password is not checked, so a correct one is refused too.
    """
    now = utcnow()
    retry_after = await _lockout_retry_after(db, email, now)
    if retry_after is not None:
        raise TooManyAttemptsError(retry_after)

    user = await db.scalar(select(User).where(User.email == email))
    if user is None or user.password_hash is None:
        # Hash anyway so an unknown email takes about as long as a wrong password.
        verify_password(password, _dummy_password_hash())
        succeeded = False
    else:
        succeeded = verify_password(password, user.password_hash)

    db.add(LoginAttempt(email=email, ip=ip, attempted_at=now, succeeded=succeeded))
    await db.commit()
    if not succeeded:
        raise InvalidCredentialsError
    return user


def _add_refresh_token(
    db: AsyncSession, user_id: int, remember_me: bool, expires_at: datetime, now: datetime
) -> str:
    token = generate_url_token()
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=hash_token(token),
            remember_me=remember_me,
            expires_at=expires_at,
            created_at=now,
        )
    )
    return token


def _lifetime(remember_me: bool) -> timedelta:
    """Remember me keeps the session for days; otherwise it ends after a few hours (#5)."""
    settings = get_settings()
    if remember_me:
        return timedelta(days=settings.refresh_token_days)
    return timedelta(hours=settings.session_refresh_hours)


def _token_is(refresh_token: str) -> ColumnElement[bool]:
    return RefreshToken.token_hash == hash_token(refresh_token)


async def _revoke(db: AsyncSession, which: ColumnElement[bool], now: datetime) -> None:
    """Revoke the refresh tokens matching `which` that are still live."""
    still_live = RefreshToken.revoked_at.is_(None)
    await db.execute(update(RefreshToken).where(which, still_live).values(revoked_at=now))


async def start_session(db: AsyncSession, user: User, remember_me: bool) -> IssuedSession:
    """Issue the first refresh token for a new sign-in."""
    now = utcnow()
    lifetime = _lifetime(remember_me)
    token = _add_refresh_token(db, user.id, remember_me, now + lifetime, now)
    await db.commit()
    return IssuedSession(user, token, remember_me, now + lifetime)


async def rotate_session(db: AsyncSession, refresh_token: str) -> IssuedSession:
    """Replace a valid refresh token with a new one; the old one stops working.

    The new token keeps the original expiry, so refreshing never extends a session past 30 days.
    """
    record = await db.scalar(select(RefreshToken).where(_token_is(refresh_token)).with_for_update())
    now = utcnow()
    if record is None or record.revoked_at is not None or record.expires_at <= now:
        raise InvalidRefreshTokenError

    user = await db.get(User, record.user_id)
    record.revoked_at = now
    token = _add_refresh_token(db, record.user_id, record.remember_me, record.expires_at, now)
    await db.commit()
    return IssuedSession(user, token, record.remember_me, record.expires_at)


async def revoke_session(db: AsyncSession, refresh_token: str) -> None:
    """Log out: the refresh token can no longer be used. Unknown tokens are ignored."""
    await _revoke(db, _token_is(refresh_token), utcnow())
    await db.commit()


async def revoke_all_sessions(db: AsyncSession, user_id: int, now: datetime) -> None:
    """Sign the student out on every browser (#9, #10). The caller commits."""
    await _revoke(db, RefreshToken.user_id == user_id, now)
