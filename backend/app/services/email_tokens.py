# #177: verification (#6) and reset (#9) links share one table, email_tokens, told apart by
# purpose. Issuing, finding and dating a link is the same for both, so it lives here once.

from datetime import datetime, timedelta

from sqlalchemy import ColumnElement, Select, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.url_tokens import generate_url_token, hash_token
from app.models import EmailToken


def _of(user_id: int, purpose: str) -> ColumnElement[bool]:
    return (EmailToken.user_id == user_id) & (EmailToken.purpose == purpose)


async def replace_link(
    db: AsyncSession, user_id: int, purpose: str, lifetime: timedelta, now: datetime
) -> str:
    """A new link in place of any earlier one with this purpose. Returns the raw token."""
    await db.execute(delete(EmailToken).where(_of(user_id, purpose)))
    token = generate_url_token()
    link = EmailToken(user_id=user_id, token_hash=hash_token(token), purpose=purpose)
    link.created_at, link.expires_at = now, now + lifetime
    db.add(link)
    return token


def link_query(token: str, purpose: str) -> Select[tuple[EmailToken]]:
    """The stored link for a raw token, if it has this purpose."""
    return select(EmailToken).where(
        EmailToken.token_hash == hash_token(token), EmailToken.purpose == purpose
    )


async def last_sent(db: AsyncSession, user_id: int, purpose: str) -> datetime | None:
    """When the newest link with this purpose was issued, or None if there is none."""
    return await db.scalar(select(func.max(EmailToken.created_at)).where(_of(user_id, purpose)))
