import hashlib
from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.clock import utcnow
from app.models.organisations import Organisation, OrganisationInvite
from app.models.schools import School
from app.models.user import User

URL = "/api/v1/admin/organisations"
BODY = {"name": "Test Society", "school_id": 1, "type": "other"}
ROUTES = [
    ("GET", URL, None),
    ("POST", URL, BODY),
    ("PUT", f"{URL}/1", BODY),
    ("POST", f"{URL}/1/invites", {"email": "a@b.ca"}),
]


@pytest.fixture
async def admin_client(
    signed_in: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> AsyncClient:
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()
    return signed_in


async def add_school(session_factory: async_sessionmaker[AsyncSession], short_name: str) -> int:
    async with session_factory() as session:
        school = School(name=f"{short_name} College", short_name=short_name, is_active=True)
        session.add(school)
        await session.commit()
        return school.id


async def add_org(
    session_factory: async_sessionmaker[AsyncSession], school_id: int, name: str
) -> int:
    async with session_factory() as session:
        org = Organisation(name=name, school_id=school_id, type="student_union")
        session.add(org)
        await session.commit()
        return org.id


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


async def test_list_shows_organisations_with_school_name(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "AAA")
    await add_org(session_factory, school_id, "Alpha Union")

    response = await admin_client.get(URL)

    assert response.status_code == 200
    [row] = response.json()
    assert row["name"] == "Alpha Union"
    assert row["school_name"] == "AAA College"
    assert row["type"] == "student_union"
    assert row["is_verified"] is False


async def test_create_records_who_and_defaults_to_unverified(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "BBB")

    response = await admin_client.post(URL, json={**BODY, "school_id": school_id})

    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Test Society"
    assert data["school_name"] == "BBB College"
    assert data["is_verified"] is False
    assert data["updated_by_email"]
    assert data["updated_at"]


async def test_create_can_set_verified(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "CCC")

    response = await admin_client.post(
        URL, json={**BODY, "school_id": school_id, "is_verified": True}
    )

    assert response.status_code == 201
    assert response.json()["is_verified"] is True


async def test_repeated_name_at_same_school_gets_409_ignoring_case(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "DDD")
    await add_org(session_factory, school_id, "Union")

    response = await admin_client.post(
        URL, json={"name": "UNION", "school_id": school_id, "type": "other"}
    )

    assert response.status_code == 409


async def test_same_name_at_another_school_is_allowed(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    first = await add_school(session_factory, "EEE")
    second = await add_school(session_factory, "FFF")
    await add_org(session_factory, first, "Union")

    response = await admin_client.post(
        URL, json={"name": "Union", "school_id": second, "type": "other"}
    )

    assert response.status_code == 201


async def test_unknown_school_gets_422(admin_client: AsyncClient) -> None:
    response = await admin_client.post(URL, json={**BODY, "school_id": 99999})
    assert response.status_code == 422


@pytest.mark.parametrize(
    "bad",
    [{"name": ""}, {"name": "x" * 151}, {"type": "club"}, {"school_id": "abc"}],
)
async def test_bad_input_gets_422(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], bad: dict
) -> None:
    school_id = await add_school(session_factory, "GGG")

    response = await admin_client.post(URL, json={**BODY, "school_id": school_id, **bad})

    assert response.status_code == 422


async def test_update_changes_fields_and_verified(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "HHH")
    org_id = await add_org(session_factory, school_id, "Old name")

    response = await admin_client.put(
        f"{URL}/{org_id}",
        json={
            "name": "New name",
            "school_id": school_id,
            "type": "international_office",
            "is_verified": True,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "New name"
    assert data["type"] == "international_office"
    assert data["is_verified"] is True


async def test_update_without_verified_keeps_it(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "III")
    org_id = await add_org(session_factory, school_id, "Keep")
    async with session_factory() as session:
        await session.execute(
            update(Organisation).where(Organisation.id == org_id).values(is_verified=True)
        )
        await session.commit()

    response = await admin_client.put(
        f"{URL}/{org_id}", json={"name": "Keep", "school_id": school_id, "type": "other"}
    )

    assert response.json()["is_verified"] is True


async def test_update_keeping_own_name_is_not_a_conflict(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "JJJ")
    org_id = await add_org(session_factory, school_id, "Same")

    response = await admin_client.put(
        f"{URL}/{org_id}", json={"name": "Same", "school_id": school_id, "type": "other"}
    )

    assert response.status_code == 200


async def test_update_unknown_organisation_gets_404(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "KKK")

    response = await admin_client.put(
        f"{URL}/99999", json={"name": "X", "school_id": school_id, "type": "other"}
    )

    assert response.status_code == 404


async def test_invite_gives_a_seven_day_link_and_stores_only_the_hash(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "LLL")
    org_id = await add_org(session_factory, school_id, "Inviters")

    response = await admin_client.post(f"{URL}/{org_id}/invites", json={"email": "new@dal.ca"})

    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "new@dal.ca"
    token = data["invite_url"].split("invite=")[1]
    async with session_factory() as session:
        row = (await session.execute(select(OrganisationInvite))).scalar_one()
    assert row.organisation_id == org_id
    assert row.token_hash == hashlib.sha256(token.encode()).hexdigest()
    assert token not in (row.token_hash, row.email)
    assert row.accepted_at is None
    remaining = row.expires_at - utcnow()
    assert timedelta(days=6, hours=23) < remaining <= timedelta(days=7)


async def test_invite_for_unknown_organisation_gets_404(admin_client: AsyncClient) -> None:
    response = await admin_client.post(f"{URL}/99999/invites", json={"email": "a@b.ca"})
    assert response.status_code == 404


@pytest.mark.parametrize("email", ["", "nope", "a@b", "a b@c.ca"])
async def test_invite_with_bad_email_gets_422(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession], email: str
) -> None:
    school_id = await add_school(session_factory, "MMM")
    org_id = await add_org(session_factory, school_id, "Badmail")

    response = await admin_client.post(f"{URL}/{org_id}/invites", json={"email": email})

    assert response.status_code == 422
