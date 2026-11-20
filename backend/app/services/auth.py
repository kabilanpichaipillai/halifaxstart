"""Sign-up and email verification (#6)."""

import math
from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.config import get_settings
from app.core.security import generate_url_token, hash_password, hash_token
from app.models import EmailToken, User
from app.services import organisations as org_service

# email_tokens holds both verify and reset links (ERD); this module only issues verify ones
# (reset links are in password_reset.py).
VERIFY_PURPOSE = "verify"


class EmailUnavailableError(Exception):
    """The email can't be used. Deliberately vague so it never confirms an account exists."""


class InvalidVerificationTokenError(Exception):
    """Unknown, used, replaced or expired link; all look the same to the caller."""


class AlreadyVerifiedError(Exception):
    pass


class ResendCooldownError(Exception):
    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__(retry_after_seconds)
        self.retry_after_seconds = retry_after_seconds


async def issue_verification_token(db: AsyncSession, user: User) -> str:
    """Replace any earlier links with a new one and return the raw token (never stored)."""
    await db.execute(
        delete(EmailToken).where(
            EmailToken.user_id == user.id, EmailToken.purpose == VERIFY_PURPOSE
        )
    )
    token = generate_url_token()
    now = utcnow()
    db.add(
        EmailToken(
            user_id=user.id,
            token_hash=hash_token(token),
            purpose=VERIFY_PURPOSE,
            expires_at=now + timedelta(hours=get_settings().verification_token_hours),
            created_at=now,
        )
    )
    await db.flush()
    return token


async def register_user(
    db: AsyncSession, email: str, password: str, invite_token: str | None = None
) -> tuple[User, str]:
    """Create an unverified account and its first verification token.

    `email` must already be trimmed and lowercased (SignupRequest does this). With an
    organisation invite (#114) the link must be usable and for this same email; the account is
    then tied to the organisation and the link is used up, all in one save.
    Raises `org_service.InvalidInviteError` for a bad link.
    """
    invite = None
    if invite_token:
        invite = await org_service.get_usable_invite(db, invite_token, lock=True)
        if not org_service.invite_matches_email(invite, email):
            raise org_service.InvalidInviteError

    existing = await db.scalar(select(User.id).where(User.email == email))
    if existing is not None:
        # Hash anyway so a taken email takes about as long as a new one.
        hash_password(password)
        raise EmailUnavailableError

    user = User(email=email, password_hash=hash_password(password))
    db.add(user)
    try:
        await db.flush()
    except IntegrityError:
        # Lost a race with a concurrent sign-up for the same email.
        await db.rollback()
        raise EmailUnavailableError from None

    if invite is not None:
        org_service.accept_invite(db, invite, user)
    token = await issue_verification_token(db, user)
    await db.commit()
    return user, token


async def resend_verification(db: AsyncSession, user: User) -> str:
    """Issue a new link (old ones stop working), at most once per cooldown window."""
    # Lock the user row so two simultaneous resends can't both pass the cooldown check.
    user = await db.scalar(select(User).where(User.id == user.id).with_for_update())
    if user.is_verified:
        raise AlreadyVerifiedError

    last_sent = await db.scalar(
        select(func.max(EmailToken.created_at)).where(
            EmailToken.user_id == user.id, EmailToken.purpose == VERIFY_PURPOSE
        )
    )
    cooldown = timedelta(seconds=get_settings().verification_resend_seconds)
    if last_sent is not None:
        wait = last_sent + cooldown - utcnow()
        if wait > timedelta(0):
            await db.rollback()
            raise ResendCooldownError(max(1, math.ceil(wait.total_seconds())))

    token = await issue_verification_token(db, user)
    await db.commit()
    return token


async def verify_email(db: AsyncSession, token: str) -> User:
    """Mark the token's account verified. The token works once and only before it expires."""
    record = await db.scalar(
        select(EmailToken)
        .where(EmailToken.token_hash == hash_token(token), EmailToken.purpose == VERIFY_PURPOSE)
        .with_for_update()
    )
    now = utcnow()
    if record is None or record.used_at is not None or record.expires_at <= now:
        raise InvalidVerificationTokenError

    user = await db.get(User, record.user_id)
    record.used_at = now
    if user.email_verified_at is None:
        user.email_verified_at = now
    await db.commit()
    return user
