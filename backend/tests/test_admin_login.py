from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.deps import User
from tests.helpers import VALID_PASSWORD, sign_up

ADMIN_LOGIN = "/api/v1/admin/login"


async def admin_login(client: AsyncClient, password: str = VALID_PASSWORD):
    return await client.post(
        ADMIN_LOGIN,
        json={"email": "student@dal.ca", "password": password, "remember_me": False},
    )


async def test_admin_gets_in(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    assert (await sign_up(client)).status_code == 201
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()

    response = await admin_login(client)

    assert response.status_code == 200
    assert response.json()["is_admin"] is True
    assert response.json()["access_token"]


async def test_student_is_refused_without_a_session(client: AsyncClient) -> None:
    assert (await sign_up(client)).status_code == 201

    response = await admin_login(client)

    assert response.status_code == 401
    assert "set-cookie" not in response.headers


async def test_wrong_password_gets_the_same_error(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    assert (await sign_up(client)).status_code == 201
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()

    wrong = await admin_login(client, password="Wrong-password-1!")
    student = await client.post(
        "/api/v1/auth/login",
        json={"email": "student@dal.ca", "password": "Wrong-password-1!"},
    )

    assert wrong.status_code == 401
    assert wrong.json() == student.json()
