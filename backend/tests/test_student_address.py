"""#15 optional address on the Profile page: /api/v1/profile/address.

The address is optional everywhere (never a prerequisite), encrypted at rest, and only ever shown
back to its owner: their Profile page, and the start of their visit pack's bus directions."""

from collections.abc import Iterator

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.main import app
from app.models import Place, StudentProfile, Task
from app.seed.loader import load_all
from app.services.address_search import AddressSearchUnavailable, get_address_search
from app.services.student_address import decrypt_address, encrypt_address
from tests.conftest import Outbox
from tests.helpers import SERVICE_CANADA, complete_onboarding, log_in, sign_up, token_from, verify

ADDRESS = "/api/v1/profile/address"
SUGGESTIONS = f"{ADDRESS}/suggestions"
HOME = "1234 Barrington St, Halifax, NS B3J 1Y9"


class FakeSearch:
    """Stands in for the geocoder, so no test reaches the network."""

    def __init__(self) -> None:
        self.queries: list[str] = []
        self.results = [HOME, "1234 Barrington St, Dartmouth, NS"]
        self.down = False

    async def suggest(self, query: str) -> list[str]:
        self.queries.append(query)
        if self.down:
            raise AddressSearchUnavailable("timeout")
        return self.results


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
def search() -> Iterator[FakeSearch]:
    fake = FakeSearch()
    app.dependency_overrides[get_address_search] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_address_search, None)


@pytest.fixture
async def student(signed_in: AsyncClient, search: FakeSearch) -> AsyncClient:
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


async def save(client: AsyncClient, address: str) -> dict:
    response = await client.put(ADDRESS, json={"address": address})
    assert response.status_code == 200, response.text
    return response.json()


# --- saving, showing and clearing ---


async def test_no_address_by_default(student: AsyncClient) -> None:
    response = await student.get(ADDRESS)

    assert response.status_code == 200
    assert response.json() == {"address": None}


async def test_a_saved_address_shows_on_return(student: AsyncClient) -> None:
    assert await save(student, HOME) == {"address": HOME}

    assert (await student.get(ADDRESS)).json() == {"address": HOME}


async def test_saving_again_replaces_the_address(student: AsyncClient) -> None:
    await save(student, HOME)
    await save(student, "5 Spring Garden Rd, Halifax, NS")

    assert (await student.get(ADDRESS)).json() == {"address": "5 Spring Garden Rd, Halifax, NS"}


async def test_the_address_is_trimmed(student: AsyncClient) -> None:
    assert await save(student, f"  {HOME}  ") == {"address": HOME}


async def test_clear_removes_it(student: AsyncClient) -> None:
    await save(student, HOME)

    response = await student.delete(ADDRESS)

    assert response.status_code == 200
    assert response.json() == {"address": None}
    assert (await student.get(ADDRESS)).json() == {"address": None}


async def test_clearing_without_an_address_is_fine(student: AsyncClient) -> None:
    assert (await student.delete(ADDRESS)).json() == {"address": None}


@pytest.mark.parametrize(("length", "status"), [(2, 422), (3, 200), (255, 200), (256, 422)])
async def test_address_length_limits(student: AsyncClient, length: int, status: int) -> None:
    response = await student.put(ADDRESS, json={"address": "a" * length})

    assert response.status_code == status


async def test_a_blank_address_is_refused(student: AsyncClient) -> None:
    assert (await student.put(ADDRESS, json={"address": "     "})).status_code == 422


async def test_an_address_holding_a_sin_is_refused_and_not_stored(
    student: AsyncClient,
) -> None:
    response = await student.put(ADDRESS, json={"address": "046 454 286 Barrington St"})

    assert response.status_code == 422
    assert (await student.get(ADDRESS)).json() == {"address": None}


async def test_saving_needs_onboarding_started(signed_in: AsyncClient) -> None:
    # The address belongs to the student profile, which onboarding creates.
    assert (await signed_in.put(ADDRESS, json={"address": HOME})).status_code == 409


async def test_redoing_onboarding_keeps_the_address(student: AsyncClient) -> None:
    await save(student, HOME)

    await complete_onboarding(student, "DAL", international=False)

    assert (await student.get(ADDRESS)).json() == {"address": HOME}


@pytest.mark.parametrize("method", ["get", "put", "delete"])
async def test_address_needs_sign_in(client: AsyncClient, method: str) -> None:
    kwargs = {"json": {"address": HOME}} if method == "put" else {}

    response = await getattr(client, method)(ADDRESS, **kwargs)

    assert response.status_code == 401


async def test_address_needs_a_verified_email(client: AsyncClient) -> None:
    await sign_up(client)
    await log_in(client)

    assert (await client.get(ADDRESS)).status_code == 403


# --- encrypted at rest, never shown to anyone else ---


async def test_the_database_holds_only_ciphertext(student: AsyncClient, db: AsyncSession) -> None:
    await save(student, HOME)

    stored = await db.scalar(select(StudentProfile.address_encrypted))

    assert stored is not None
    assert "Barrington" not in stored
    assert decrypt_address(stored) == HOME


def test_encryption_round_trips_and_differs_each_time() -> None:
    first, second = encrypt_address(HOME), encrypt_address(HOME)

    assert first != second
    assert decrypt_address(first) == decrypt_address(second) == HOME


def test_ciphertext_from_another_key_reads_as_no_address() -> None:
    # After a SECRET_KEY change the old ciphertext can't be read; the student just adds it again.
    stored = encrypt_address(HOME, secret="an-old-secret-key")

    assert decrypt_address(stored) is None


async def test_another_student_never_sees_it(student: AsyncClient, outbox: Outbox) -> None:
    await save(student, HOME)
    student.cookies.clear()
    await sign_up(student, email="other@smu.ca")
    await verify(student, token_from(outbox.messages[-1]))
    await log_in(student, email="other@smu.ca")
    await complete_onboarding(student, "SMU", international=False)

    assert (await student.get(ADDRESS)).json() == {"address": None}


@pytest.mark.parametrize("path", ["/api/v1/auth/me", "/api/v1/onboarding", "/api/v1/checklist"])
async def test_other_student_screens_leave_it_out(student: AsyncClient, path: str) -> None:
    await save(student, HOME)

    response = await student.get(path)

    assert response.status_code == 200
    assert "Barrington" not in response.text


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/admin/tasks",
        "/api/v1/admin/feedback",
        "/api/v1/admin/reports?status=open",
        "/api/v1/admin/assistant/unanswered",
    ],
)
async def test_admin_screens_never_show_it(
    admin_client: AsyncClient, search: FakeSearch, path: str
) -> None:
    await complete_onboarding(admin_client, "SMU", international=False)
    await save(admin_client, HOME)

    response = await admin_client.get(path)

    assert response.status_code == 200
    assert "Barrington" not in response.text


# --- suggestions after 3 characters ---


async def test_suggestions_come_from_the_address_search(
    student: AsyncClient, search: FakeSearch
) -> None:
    response = await student.get(SUGGESTIONS, params={"q": "1234 Barr"})

    assert response.status_code == 200
    assert response.json() == {"suggestions": search.results}
    assert search.queries == ["1234 Barr"]


@pytest.mark.parametrize(("query", "status"), [("ab", 422), ("  ab  ", 422), ("abc", 200)])
async def test_suggestions_start_at_three_characters(
    student: AsyncClient, query: str, status: int
) -> None:
    assert (await student.get(SUGGESTIONS, params={"q": query})).status_code == status


@pytest.mark.parametrize(("length", "status"), [(100, 200), (101, 422)])
async def test_suggestion_query_length_limit(
    student: AsyncClient, length: int, status: int
) -> None:
    assert (await student.get(SUGGESTIONS, params={"q": "a" * length})).status_code == status


async def test_a_query_holding_a_sin_never_leaves_the_server(
    student: AsyncClient, search: FakeSearch
) -> None:
    response = await student.get(SUGGESTIONS, params={"q": "046-454-286"})

    assert response.status_code == 422
    assert search.queries == []


async def test_no_suggestions_while_the_search_is_down(
    student: AsyncClient, search: FakeSearch
) -> None:
    # The student can still save what they typed.
    search.down = True

    response = await student.get(SUGGESTIONS, params={"q": "1234 Barr"})

    assert response.status_code == 200
    assert response.json() == {"suggestions": []}


async def test_suggestions_need_sign_in(client: AsyncClient, search: FakeSearch) -> None:
    assert (await client.get(SUGGESTIONS, params={"q": "1234 Barr"})).status_code == 401


# --- the visit pack's directions start from it ---


async def with_office(db: AsyncSession) -> Task:
    place = Place(**SERVICE_CANADA)
    db.add(place)
    await db.flush()
    sin = await db.scalar(select(Task).where(Task.slug == "sin"))
    sin.place_id = place.id
    await db.commit()
    return sin


async def directions(client: AsyncClient, task: Task) -> dict:
    response = await client.get(f"/api/v1/checklist/tasks/{task.id}/visit-pack")
    assert response.status_code == 200, response.text
    return response.json()["directions"]


async def test_directions_start_from_the_saved_address(
    student: AsyncClient, db: AsyncSession
) -> None:
    sin = await with_office(db)
    await save(student, HOME)

    assert await directions(student, sin) == {
        "origin": HOME,
        "from_campus": False,
        "destination": "1 Test Street, Halifax, NS",
    }


async def test_directions_go_back_to_campus_after_clearing(
    student: AsyncClient, db: AsyncSession
) -> None:
    sin = await with_office(db)
    await save(student, HOME)
    await student.delete(ADDRESS)

    found = await directions(student, sin)

    assert (found["origin"], found["from_campus"]) == ("Saint Mary's University, Halifax", True)


async def test_school_other_starts_from_the_address_too(
    signed_in: AsyncClient, search: FakeSearch, db: AsyncSession
) -> None:
    await complete_onboarding(signed_in, "Other", international=True, home_country="IN")
    sin = await with_office(db)
    await save(signed_in, HOME)

    found = await directions(signed_in, sin)

    assert (found["origin"], found["from_campus"]) == (HOME, False)
