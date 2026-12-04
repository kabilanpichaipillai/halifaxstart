import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.schools import School
from app.models.user import User

URL = "/api/v1/admin/schools"
BODY = {"name": "Test College", "short_name": "TC"}
ROUTES = [
    ("GET", URL, None),
    ("POST", URL, BODY),
    ("PUT", f"{URL}/1", BODY),
    ("PATCH", f"{URL}/1/active", {"is_active": False}),
]


async def add_school(
    session_factory: async_sessionmaker[AsyncSession],
    short_name: str,
    is_active: bool = True,
) -> int:
    async with session_factory() as session:
        school = School(name=f"{short_name} College", short_name=short_name, is_active=is_active)
        session.add(school)
        await session.commit()
        return school.id


async def get_school(session_factory: async_sessionmaker[AsyncSession], school_id: int) -> School:
    async with session_factory() as session:
        return (await session.execute(select(School).where(School.id == school_id))).scalar_one()


@pytest.mark.parametrize(("method", "url", "body"), ROUTES)
async def test_no_sign_in_gets_401(
    client: AsyncClient, method: str, url: str, body: dict | None
) -> None:
    response = await client.request(method, url, json=body)
    assert response.status_code == 401


@pytest.mark.parametrize(("method", "url", "body"), ROUTES)
async def test_student_gets_403(
    signed_in: AsyncClient, method: str, url: str, body: dict | None
) -> None:
    response = await signed_in.request(method, url, json=body)
    assert response.status_code == 403
    assert response.json()["detail"] == "Not allowed"


async def test_list_includes_inactive_schools(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await add_school(session_factory, "AAA")
    await add_school(session_factory, "ZZZ", is_active=False)

    response = await admin_client.get(URL)

    assert response.status_code == 200
    by_short = {s["short_name"]: s for s in response.json()}
    assert by_short["AAA"]["is_active"] is True
    assert by_short["ZZZ"]["is_active"] is False
    assert by_short["AAA"]["updated_by_email"] is None


async def test_create_stamps_who_and_when(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    response = await admin_client.post(URL, json={**BODY, "city": " Halifax ", "website": ""})

    assert response.status_code == 201
    data = response.json()
    assert data["city"] == "Halifax"
    assert data["website"] is None
    assert data["is_active"] is True
    assert data["updated_at"] is not None
    async with session_factory() as session:
        admin = (await session.execute(select(User))).scalars().one()
    assert data["updated_by_email"] == admin.email
    school = await get_school(session_factory, data["id"])
    assert school.updated_by == admin.id


async def test_create_rejects_repeated_short_name(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await add_school(session_factory, "DAL")

    response = await admin_client.post(URL, json={**BODY, "short_name": "dal"})

    assert response.status_code == 409


async def test_create_rejects_blank_name(admin_client: AsyncClient) -> None:
    response = await admin_client.post(URL, json={**BODY, "name": "   "})
    assert response.status_code == 422


async def test_update_changes_fields_and_stamps(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "OLD")

    response = await admin_client.put(
        f"{URL}/{school_id}",
        json={**BODY, "includes_transit_pass": True, "website": "https://tc.ca"},
    )

    assert response.status_code == 200
    school = await get_school(session_factory, school_id)
    assert school.name == "Test College"
    assert school.short_name == "TC"
    assert school.includes_transit_pass is True
    assert school.website == "https://tc.ca"
    assert school.updated_by is not None


async def test_update_keeps_own_short_name_but_not_anothers(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    first = await add_school(session_factory, "ONE")
    await add_school(session_factory, "TWO")

    same = await admin_client.put(f"{URL}/{first}", json={**BODY, "short_name": "ONE"})
    clash = await admin_client.put(f"{URL}/{first}", json={**BODY, "short_name": "two"})

    assert same.status_code == 200
    assert clash.status_code == 409


async def test_update_missing_school_gets_404(admin_client: AsyncClient) -> None:
    response = await admin_client.put(f"{URL}/9999", json=BODY)
    assert response.status_code == 404


async def test_turning_a_school_off_hides_it_from_students(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "GONE")

    response = await admin_client.patch(f"{URL}/{school_id}/active", json={"is_active": False})

    assert response.status_code == 200
    assert response.json()["is_active"] is False
    students = await admin_client.get("/api/v1/schools")
    assert "GONE" not in [s["short_name"] for s in students.json()]


@pytest.mark.parametrize("is_active", [False, True])
async def test_update_can_turn_a_school_on_or_off(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], is_active: bool
) -> None:
    school_id = await add_school(session_factory, "OLD")

    response = await admin_client.put(f"{URL}/{school_id}", json={**BODY, "is_active": is_active})

    assert response.status_code == 200
    assert (await get_school(session_factory, school_id)).is_active is is_active
