from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.api.v1.assistant import get_answerer
from app.core.db import get_db
from app.main import app
from app.models import Base, User
from app.services.address_search import NoAddressSearch, get_address_search
from app.services.answerers import KeywordAnswerer
from app.services.canned_answers import CannedAnswerer
from app.services.email import OutgoingEmail, get_email_sender
from tests.helpers import log_in, sign_up, token_from, verify


class Outbox:
    """In-memory email sender: records messages instead of sending them."""

    def __init__(self) -> None:
        self.messages: list[OutgoingEmail] = []
        self.fail = False

    async def send(self, email: OutgoingEmail) -> None:
        if self.fail:
            raise ConnectionError("SMTP server unavailable")
        self.messages.append(email)


@pytest.fixture
async def session_factory() -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    """A fresh in-memory SQLite database per test, with the current model tables."""
    engine = create_async_engine(
        "sqlite+aiosqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield async_sessionmaker(engine, expire_on_commit=False)
    await engine.dispose()


@pytest.fixture
async def db(session_factory: async_sessionmaker[AsyncSession]) -> AsyncIterator[AsyncSession]:
    """A session for assertions and arranging data directly in the test database."""
    async with session_factory() as session:
        yield session


@pytest.fixture
def outbox() -> Outbox:
    return Outbox()


@pytest.fixture
async def client(
    session_factory: async_sessionmaker[AsyncSession], outbox: Outbox
) -> AsyncIterator[AsyncClient]:
    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_email_sender] = lambda: outbox
    # The keyword answerer whatever backend/.env says, so a real OPENROUTER_API_KEY there never
    # makes a test call the network (#47).
    app.dependency_overrides[get_answerer] = lambda: CannedAnswerer(otherwise=KeywordAnswerer())
    # #15: never the real geocoder; address tests swap in their own fake.
    app.dependency_overrides[get_address_search] = NoAddressSearch
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture
async def signed_in(client: AsyncClient, outbox: Outbox) -> AsyncClient:
    """`client` holding the session cookies of a freshly signed-up, activated and logged-in
    student."""
    assert (await sign_up(client)).status_code == 201
    assert (await verify(client, token_from(outbox.messages[-1]))).status_code == 200
    assert (await log_in(client)).status_code == 200
    return client


@pytest.fixture
async def admin_client(
    signed_in: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> AsyncClient:
    """`signed_in`, made an admin (admins are seeded by the team, so there is no API for it)."""
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()
    return signed_in
