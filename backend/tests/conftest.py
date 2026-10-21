from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.core.db import get_db
from app.main import app
from app.models import Base, User


@pytest.fixture
async def db() -> AsyncIterator[AsyncSession]:
    """A fresh in-memory SQLite database per test (CI has no MariaDB service)."""
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with async_sessionmaker(engine, expire_on_commit=False)() as session:
        yield session
    await engine.dispose()


@pytest.fixture
async def client(db: AsyncSession) -> AsyncIterator[AsyncClient]:
    app.dependency_overrides[get_db] = lambda: db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture
async def student(db: AsyncSession) -> User:
    user = User(email="student@dal.ca")
    db.add(user)
    await db.commit()
    return user


@pytest.fixture
async def signed_in(client: AsyncClient, student: User) -> AsyncClient:
    """`client` with `student` signed in (stands in for the session lookup from #127)."""
    app.dependency_overrides[get_current_user] = lambda: student
    return client
