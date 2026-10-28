from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.deps import AdminUser, User
from app.main import app


@app.get("/api/v1/_test/admin-only")
async def admin_only(user: AdminUser) -> dict[str, bool]:
    return {"ok": True}


async def test_no_sign_in_gets_401(client: AsyncClient) -> None:
    response = await client.get("/api/v1/_test/admin-only")
    assert response.status_code == 401


async def test_student_gets_403(signed_in: AsyncClient) -> None:
    response = await signed_in.get("/api/v1/_test/admin-only")
    assert response.status_code == 403
    assert response.json()["detail"] == "Not allowed"


async def test_admin_gets_200(
    signed_in: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()

    response = await signed_in.get("/api/v1/_test/admin-only")
    assert response.status_code == 200
    assert response.json() == {"ok": True}
