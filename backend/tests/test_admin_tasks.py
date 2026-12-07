import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import Place, School, StudentTaskState, Task, User

URL = "/api/v1/admin/tasks"
BODY = {
    "title": "Open a bank account",
    "short_description": "Get a Canadian bank account",
    "category": "finance",
    "priority_group": "do_soon",
}
ROUTES = [
    ("GET", URL, None),
    ("GET", f"{URL}/1", None),
    ("POST", URL, BODY),
    ("PUT", f"{URL}/1", BODY),
    ("PATCH", f"{URL}/1/active", {"is_active": False}),
    ("POST", f"{URL}/1/verify", None),
]


@pytest.fixture
async def admin_client(
    signed_in: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> AsyncClient:
    async with session_factory() as session:
        await session.execute(update(User).values(is_admin=True))
        await session.commit()
    return signed_in


async def add_task(
    session_factory: async_sessionmaker[AsyncSession], slug: str, **fields: object
) -> int:
    values = {
        "title": slug.title(),
        "short_description": f"About {slug}",
        "category": "finance",
        "priority_group": "do_soon",
    } | fields
    async with session_factory() as session:
        task = Task(slug=slug, **values)
        session.add(task)
        await session.commit()
        return task.id


async def add_school(session_factory: async_sessionmaker[AsyncSession], short_name: str) -> int:
    async with session_factory() as session:
        school = School(name=f"{short_name} College", short_name=short_name, is_active=True)
        session.add(school)
        await session.commit()
        return school.id


async def add_place(session_factory: async_sessionmaker[AsyncSession], slug: str) -> int:
    """A place with every required column filled, whatever the table asks for."""
    filler = {bool: True, int: 1, str: "Test"}
    values = {
        column.name: filler[column.type.python_type]
        for column in Place.__table__.columns
        if not (column.nullable or column.primary_key or column.default or column.server_default)
    }
    async with session_factory() as session:
        place = Place(**(values | {"slug": slug}))
        session.add(place)
        await session.commit()
        return place.id


async def admin_email(session_factory: async_sessionmaker[AsyncSession]) -> str:
    async with session_factory() as session:
        return (await session.execute(select(User.email))).scalar_one()


async def get_task(session_factory: async_sessionmaker[AsyncSession], task_id: int) -> Task:
    async with session_factory() as session:
        return (await session.execute(select(Task).where(Task.id == task_id))).scalar_one()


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


async def test_list_includes_inactive_tasks(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await add_task(session_factory, "alpha")
    await add_task(session_factory, "zulu", is_active=False)

    response = await admin_client.get(URL)

    assert response.status_code == 200
    assert [(row["slug"], row["is_active"]) for row in response.json()] == [
        ("alpha", True),
        ("zulu", False),
    ]


async def test_list_filters_by_search_category_and_active(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await add_task(session_factory, "bank", title="Open a bank account")
    await add_task(session_factory, "sin", title="Apply for a SIN", category="legal_immigration")
    await add_task(session_factory, "old", title="Old bank rule", is_active=False)

    by_text = await admin_client.get(URL, params={"q": "BANK"})
    by_category = await admin_client.get(URL, params={"category": "legal_immigration"})
    by_active = await admin_client.get(URL, params={"active": "true"})

    assert [row["slug"] for row in by_text.json()] == ["old", "bank"]
    assert [row["slug"] for row in by_category.json()] == ["sin"]
    assert [row["slug"] for row in by_active.json()] == ["sin", "bank"]


async def test_personal_tasks_are_never_shown_to_an_admin(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    """#123: a student's personal task and progress stay private."""
    task_id = await add_task(session_factory, "bank")
    async with session_factory() as session:
        session.add(
            StudentTaskState(
                user_id=1, is_personal=True, custom_title="Buy my secret gift", status="done"
            )
        )
        session.add(StudentTaskState(user_id=1, task_id=task_id, status="done"))
        await session.commit()

    listing = await admin_client.get(URL)
    detail = await admin_client.get(f"{URL}/{task_id}")

    assert "secret gift" not in listing.text + detail.text
    assert [row["slug"] for row in listing.json()] == ["bank"]
    assert "status" not in detail.json()


async def test_get_one_and_missing(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    task_id = await add_task(session_factory, "bank")

    assert (await admin_client.get(f"{URL}/{task_id}")).json()["slug"] == "bank"
    assert (await admin_client.get(f"{URL}/999")).status_code == 404


async def test_create_makes_a_slug_and_records_who_saved_it(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    response = await admin_client.post(URL, json=BODY)

    assert response.status_code == 201
    body = response.json()
    assert body["slug"] == "open-a-bank-account"
    assert body["is_active"] is True
    assert body["last_verified_at"] is None
    assert body["updated_by_email"] == await admin_email(session_factory)
    saved = await get_task(session_factory, body["id"])
    assert saved.created_by == 1
    assert saved.updated_by == 1


async def test_create_twice_gives_the_second_a_numbered_slug(admin_client: AsyncClient) -> None:
    await admin_client.post(URL, json=BODY)

    second = await admin_client.post(URL, json=BODY)

    assert second.json()["slug"] == "open-a-bank-account-2"


async def test_create_with_a_slug_that_is_taken_gets_409(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await add_task(session_factory, "bank")

    response = await admin_client.post(URL, json=BODY | {"slug": "bank"})

    assert response.status_code == 409
    assert response.json()["detail"] == "That slug is already used"


async def test_create_saves_every_field(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "AAA")
    first = await add_task(session_factory, "sin")
    body = BODY | {
        "slug": "bank",
        "full_description": "## Steps\n1. Go",
        "estimated_time_minutes": 45,
        "is_international_only": True,
        "is_application": True,
        "deadline_type": "arrival_relative",
        "deadline_days_offset": 14,
        "required_documents": ["Passport", "Study permit"],
        "official_links": [{"label": "RBC", "url": "https://www.rbc.com"}],
        "source_url": "https://example.ca/bank",
        "school_ids": [school_id],
        "prerequisite_ids": [first],
    }

    response = await admin_client.post(URL, json=body)

    assert response.status_code == 201
    out = response.json()
    assert out["school_ids"] == [school_id]
    assert out["prerequisite_ids"] == [first]
    assert out["required_documents"] == ["Passport", "Study permit"]
    assert out["official_links"] == [{"label": "RBC", "url": "https://www.rbc.com"}]
    assert out["deadline_days_offset"] == 14
    assert (await admin_client.get(f"{URL}/{out['id']}")).json() == out


@pytest.mark.parametrize(
    "extra",
    [
        {"school_ids": [999]},
        {"prerequisite_ids": [999]},
        {"place_id": 999},
    ],
)
async def test_create_with_an_unknown_reference_gets_422(
    admin_client: AsyncClient, extra: dict
) -> None:
    response = await admin_client.post(URL, json=BODY | extra)

    assert response.status_code == 422


async def test_create_with_a_known_place_is_saved(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    place_id = await add_place(session_factory, "service-canada")

    response = await admin_client.post(URL, json=BODY | {"place_id": place_id})

    assert response.status_code == 201
    assert response.json()["place_id"] == place_id


@pytest.mark.parametrize(
    "extra",
    [
        {"deadline_type": "arrival_relative"},
        {"deadline_type": "fixed_date"},
        {"required_documents": [f"Doc {n}" for n in range(16)]},
        {"official_links": [{"label": f"L{n}", "url": "https://a.ca"} for n in range(7)]},
        {"official_links": [{"label": "Bad", "url": "javascript:alert(1)"}]},
        {"category": "personal"},
        {"category": "Settling In"},
        {"priority_group": "whenever"},
        {"title": "   "},
        {"estimated_time_minutes": 0},
    ],
)
async def test_create_that_breaks_a_rule_gets_422(admin_client: AsyncClient, extra: dict) -> None:
    response = await admin_client.post(URL, json=BODY | extra)

    assert response.status_code == 422


async def test_a_deadline_type_of_none_drops_any_offset_or_date(admin_client: AsyncClient) -> None:
    response = await admin_client.post(
        URL, json=BODY | {"deadline_days_offset": 5, "fixed_deadline_date": "2027-01-31"}
    )

    out = response.json()
    assert out["deadline_type"] == "none"
    assert out["deadline_days_offset"] is None
    assert out["fixed_deadline_date"] is None


async def test_a_fixed_deadline_is_saved(admin_client: AsyncClient) -> None:
    response = await admin_client.post(
        URL, json=BODY | {"deadline_type": "fixed_date", "fixed_deadline_date": "2027-01-31"}
    )

    assert response.json()["fixed_deadline_date"] == "2027-01-31"


async def test_update_changes_the_fields_but_not_the_slug(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "AAA")
    task_id = await add_task(session_factory, "bank")

    response = await admin_client.put(
        f"{URL}/{task_id}",
        json=BODY | {"title": "Bank, updated", "school_ids": [school_id], "category": "housing"},
    )

    assert response.status_code == 200
    out = response.json()
    assert (out["slug"], out["title"], out["category"]) == ("bank", "Bank, updated", "housing")
    assert out["school_ids"] == [school_id]
    assert out["updated_by_email"] == await admin_email(session_factory)


async def test_update_can_clear_schools_and_prerequisites(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    school_id = await add_school(session_factory, "AAA")
    first = await add_task(session_factory, "sin")
    created = await admin_client.post(
        URL, json=BODY | {"slug": "bank", "school_ids": [school_id], "prerequisite_ids": [first]}
    )

    response = await admin_client.put(f"{URL}/{created.json()['id']}", json=BODY)

    assert response.json()["school_ids"] == []
    assert response.json()["prerequisite_ids"] == []


async def test_update_of_a_missing_task_gets_404(admin_client: AsyncClient) -> None:
    assert (await admin_client.put(f"{URL}/999", json=BODY)).status_code == 404


async def test_a_task_cannot_depend_on_itself(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    task_id = await add_task(session_factory, "bank")

    response = await admin_client.put(
        f"{URL}/{task_id}", json=BODY | {"prerequisite_ids": [task_id]}
    )

    assert response.status_code == 422
    assert "loop" in response.json()["detail"]


async def test_a_dependency_loop_is_refused_and_named(admin_client: AsyncClient) -> None:
    sin = (await admin_client.post(URL, json=BODY | {"slug": "sin"})).json()["id"]
    bank = (
        await admin_client.post(URL, json=BODY | {"slug": "bank", "prerequisite_ids": [sin]})
    ).json()["id"]

    response = await admin_client.put(f"{URL}/{sin}", json=BODY | {"prerequisite_ids": [bank]})

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail.startswith("Dependency loop: ")
    assert "sin" in detail
    assert "bank" in detail
    assert (await admin_client.get(f"{URL}/{sin}")).json()["prerequisite_ids"] == []


async def test_turn_off_and_on(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    task_id = await add_task(session_factory, "bank")

    off = await admin_client.patch(f"{URL}/{task_id}/active", json={"is_active": False})
    assert off.json()["is_active"] is False
    assert (await get_task(session_factory, task_id)).is_active is False

    on = await admin_client.patch(f"{URL}/{task_id}/active", json={"is_active": True})
    assert on.json()["is_active"] is True


async def test_turn_off_of_a_missing_task_gets_404(admin_client: AsyncClient) -> None:
    response = await admin_client.patch(f"{URL}/999/active", json={"is_active": False})

    assert response.status_code == 404


async def test_verify_stamps_the_check_date(
    admin_client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    task_id = await add_task(session_factory, "bank")

    response = await admin_client.post(f"{URL}/{task_id}/verify")

    assert response.status_code == 200
    assert response.json()["last_verified_at"] is not None
    assert (await get_task(session_factory, task_id)).last_verified_at is not None
    assert (await admin_client.post(f"{URL}/999/verify")).status_code == 404


@pytest.mark.parametrize(("method", "path", "body"), [r for r in ROUTES if "/1" in r[1]])
async def test_every_route_says_which_task_was_not_found(
    admin_client: AsyncClient, method: str, path: str, body: object
) -> None:
    response = await admin_client.request(method, path.replace("/1", "/999"), json=body)

    assert (response.status_code, response.json()["detail"]) == (404, "Task not found")


async def test_a_title_with_no_letters_or_numbers_cannot_make_a_slug(
    admin_client: AsyncClient,
) -> None:
    response = await admin_client.post(URL, json=BODY | {"title": "!!! ???"})

    assert response.status_code == 422
    assert response.json()["detail"] == "The title needs letters or numbers to make a slug from"
