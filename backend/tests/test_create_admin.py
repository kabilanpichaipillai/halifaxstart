from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.passwords import hash_password
from app.models.user import User
from app.seed.create_admin import create_admin

PASSWORD = "Admin-demo-pass1!"


async def get_user(session_factory: async_sessionmaker[AsyncSession], email: str) -> User:
    async with session_factory() as session:
        result = await session.execute(select(User).where(User.email == email))
        return result.scalar_one()


async def test_creates_verified_admin(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        outcome = await create_admin(session, " Admin@Dal.ca ", PASSWORD)

    user = await get_user(session_factory, "admin@dal.ca")
    assert outcome == "created"
    assert user.is_admin is True
    assert user.is_verified is True


async def test_promotes_existing_account_and_keeps_password(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    original_hash = hash_password("Student-pass-1!")
    async with session_factory() as session:
        session.add(User(email="student@dal.ca", password_hash=original_hash))
        await session.commit()

    async with session_factory() as session:
        outcome = await create_admin(session, "student@dal.ca", PASSWORD)

    user = await get_user(session_factory, "student@dal.ca")
    assert outcome == "promoted"
    assert user.is_admin is True
    assert user.password_hash == original_hash


async def test_created_admin_can_sign_in(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    async with session_factory() as session:
        await create_admin(session, "admin@dal.ca", PASSWORD)

    response = await client.post(
        "/api/v1/admin/login",
        json={"email": "admin@dal.ca", "password": PASSWORD, "remember_me": False},
    )
    assert response.status_code == 200
