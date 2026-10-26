from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User


async def set_display_name(db: AsyncSession, user: User, display_name: str | None) -> User:
    """#14: saves (or clears, with None) the name the app greets the student with."""
    user.display_name = display_name
    await db.commit()
    return user
