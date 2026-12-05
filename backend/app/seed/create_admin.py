"""Create an admin, or promote an existing account.

Usage (after `alembic upgrade head`):
    python -m app.seed.create_admin admin@dal.ca
The password is asked for at the prompt, so it never lands in shell history.
"""

import asyncio
import getpass
import sys

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.db import SessionLocal, engine
from app.core.passwords import hash_password
from app.models.user import User


async def create_admin(db: AsyncSession, email: str, password: str) -> str:
    """#147: make `email` an admin. An existing account keeps its password."""
    email = email.strip().lower()
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None:
        db.add(
            User(
                email=email,
                password_hash=hash_password(password),
                email_verified_at=utcnow(),
                is_admin=True,
            )
        )
        outcome = "created"
    else:
        user.is_admin = True
        outcome = "promoted"
    await db.commit()
    return outcome


async def main(email: str) -> None:
    password = getpass.getpass("Admin password: ")
    async with SessionLocal() as db:
        outcome = await create_admin(db, email, password)
    await engine.dispose()
    print(f"{email}: {outcome}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python -m app.seed.create_admin EMAIL")
    asyncio.run(main(sys.argv[1]))
