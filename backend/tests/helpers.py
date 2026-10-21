import re
from datetime import timedelta

from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmailVerificationToken
from app.services.email import OutgoingEmail

VALID_PASSWORD = "maple2026"


async def sign_up(
    client: AsyncClient,
    email: str = "student@dal.ca",
    password: str = VALID_PASSWORD,
    confirm_password: str | None = None,
) -> Response:
    return await client.post(
        "/api/v1/auth/signup",
        json={
            "email": email,
            "password": password,
            "confirmPassword": password if confirm_password is None else confirm_password,
        },
    )


def token_from(email: OutgoingEmail) -> str:
    match = re.search(r"/verify-email\?token=([A-Za-z0-9_\-]+)", email.body)
    assert match, "verification email has no link"
    return match.group(1)


async def verify(client: AsyncClient, token: str) -> Response:
    return await client.post("/api/v1/auth/verify-email", json={"token": token})


async def resend(client: AsyncClient, headers: dict[str, str] | None = None) -> Response:
    return await client.post("/api/v1/auth/resend-verification", headers=headers)


async def age_tokens(db: AsyncSession, by: timedelta) -> None:
    """Move every verification token back in time, as if it was sent `by` ago."""
    for record in await db.scalars(select(EmailVerificationToken)):
        record.created_at -= by
        record.expires_at -= by
    await db.commit()
