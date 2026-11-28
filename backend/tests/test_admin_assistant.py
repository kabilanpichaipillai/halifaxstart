"""#52b (A7): admins see unanswered assistant questions and change the daily limit."""

from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.models import AssistantDailyUsage, AssistantUnansweredLog, User
from app.services.assistant_usage import daily_question_limit, halifax_day

URL = "/api/v1/admin/assistant"
SUMMARY = f"{URL}/summary"
UNANSWERED = f"{URL}/unanswered"
LIMIT = f"{URL}/limit"
ROUTES = [
    ("GET", SUMMARY, None),
    ("GET", UNANSWERED, None),
    ("PATCH", f"{UNANSWERED}/1", {"is_addressed": True}),
    ("PUT", LIMIT, {"limit": 20}),
]
ROW_KEYS = {
    "id",
    "question_text",
    "student_type",
    "occurrence_count",
    "last_asked_at",
    "is_addressed",
}


def utc_now() -> datetime:
    """Stored timestamps are UTC without a zone."""
    return datetime.now(UTC).replace(tzinfo=None)


@pytest.fixture
async def add_unanswered(session_factory: async_sessionmaker[AsyncSession]):
    async def add(text: str, **changes) -> int:
        async with session_factory() as session:
            row = AssistantUnansweredLog(
                **{
                    "question_text": text,
                    "normalized_query": text.lower().strip("?"),
                    "student_type": "international",
                    "occurrence_count": 1,
                    "last_asked_at": utc_now(),
                    "is_addressed": False,
                    **changes,
                }
            )
            session.add(row)
            await session.commit()
            return row.id

    return add


@pytest.fixture
async def add_usage(session_factory: async_sessionmaker[AsyncSession]):
    async def add(count: int, days_ago: int = 0) -> None:
        async with session_factory() as session:
            user_id = await session.scalar(select(User.id))
            day = halifax_day(datetime.now(UTC) - timedelta(days=days_ago))
            session.add(AssistantDailyUsage(user_id=user_id, usage_date=day, question_count=count))
            await session.commit()

    return add


# --- only admins ---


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


# --- today's numbers ---


async def test_summary_starts_at_zero_with_the_default_limit(admin_client: AsyncClient) -> None:
    response = await admin_client.get(SUMMARY)

    assert response.status_code == 200
    assert response.json() == {
        "today_asked": 0,
        "today_unanswered": 0,
        "estimated_cost_cad": 0,
        "daily_limit": get_settings().assistant_daily_limit,
    }


async def test_summary_counts_only_todays_questions(admin_client: AsyncClient, add_usage) -> None:
    await add_usage(5)
    await add_usage(7, days_ago=2)

    body = (await admin_client.get(SUMMARY)).json()

    assert body["today_asked"] == 5


async def test_summary_estimates_the_cost_from_the_questions_asked(
    admin_client: AsyncClient, add_usage
) -> None:
    await add_usage(5)

    body = (await admin_client.get(SUMMARY)).json()

    assert body["estimated_cost_cad"] == 0.05


async def test_summary_counts_unanswered_questions_last_asked_today(
    admin_client: AsyncClient, add_unanswered
) -> None:
    await add_unanswered("Where is the bus?")
    await add_unanswered("What is a SIN?")
    await add_unanswered("Old question?", last_asked_at=utc_now() - timedelta(days=3))
    await add_unanswered("Done question?", is_addressed=True)

    body = (await admin_client.get(SUMMARY)).json()

    assert body["today_unanswered"] == 2


# --- the unanswered list ---


async def test_list_is_empty_to_begin_with(admin_client: AsyncClient) -> None:
    response = await admin_client.get(UNANSWERED)

    assert response.status_code == 200
    assert response.json() == []


async def test_list_shows_the_most_asked_first(admin_client: AsyncClient, add_unanswered) -> None:
    await add_unanswered("Rare question?", occurrence_count=1)
    await add_unanswered("Common question?", occurrence_count=9)
    await add_unanswered("Middle question?", occurrence_count=4)

    rows = (await admin_client.get(UNANSWERED)).json()

    assert [row["question_text"] for row in rows] == [
        "Common question?",
        "Middle question?",
        "Rare question?",
    ]


async def test_list_hides_addressed_questions_unless_asked_for(
    admin_client: AsyncClient, add_unanswered
) -> None:
    await add_unanswered("Open question?")
    await add_unanswered("Done question?", is_addressed=True)

    open_only = (await admin_client.get(UNANSWERED)).json()
    everything = (await admin_client.get(UNANSWERED, params={"include_addressed": "true"})).json()

    assert [row["question_text"] for row in open_only] == ["Open question?"]
    assert len(everything) == 2


async def test_list_shows_count_and_last_asked_but_never_who_asked(
    admin_client: AsyncClient, add_unanswered
) -> None:
    await add_unanswered("Where is the bus?", occurrence_count=3)

    row = (await admin_client.get(UNANSWERED)).json()[0]

    assert set(row) == ROW_KEYS
    assert row["occurrence_count"] == 3
    assert row["student_type"] == "international"


# --- mark addressed ---


async def test_mark_addressed_saves_it(
    admin_client: AsyncClient, db: AsyncSession, add_unanswered
) -> None:
    row_id = await add_unanswered("Where is the bus?")

    response = await admin_client.patch(f"{UNANSWERED}/{row_id}", json={"is_addressed": True})

    assert response.status_code == 200
    assert response.json()["is_addressed"] is True
    row = await db.scalar(
        select(AssistantUnansweredLog)
        .where(AssistantUnansweredLog.id == row_id)
        .execution_options(populate_existing=True)
    )
    assert row.is_addressed is True


async def test_mark_addressed_can_be_undone(admin_client: AsyncClient, add_unanswered) -> None:
    row_id = await add_unanswered("Where is the bus?", is_addressed=True)

    response = await admin_client.patch(f"{UNANSWERED}/{row_id}", json={"is_addressed": False})

    assert response.json()["is_addressed"] is False


async def test_mark_addressed_unknown_question_gets_404(admin_client: AsyncClient) -> None:
    response = await admin_client.patch(f"{UNANSWERED}/999", json={"is_addressed": True})

    assert response.status_code == 404
    assert response.json()["detail"] == "Question not found"


@pytest.mark.parametrize("body", [{}, {"is_addressed": "yes"}, {"is_addressed": 1}])
async def test_mark_addressed_needs_true_or_false(
    admin_client: AsyncClient, add_unanswered, body: dict
) -> None:
    row_id = await add_unanswered("Where is the bus?")

    response = await admin_client.patch(f"{UNANSWERED}/{row_id}", json=body)

    assert response.status_code == 422


# --- the daily limit ---


async def test_changing_the_limit_saves_it_for_students(
    admin_client: AsyncClient, db: AsyncSession
) -> None:
    response = await admin_client.put(LIMIT, json={"limit": 12})

    assert response.status_code == 200
    assert response.json() == {"daily_limit": 12}
    assert await daily_question_limit(db) == 12
    assert (await admin_client.get(SUMMARY)).json()["daily_limit"] == 12


@pytest.mark.parametrize("limit", [0, -5, 1001, "20", 2.5, None])
async def test_limit_must_be_a_whole_number_from_1_to_1000(
    admin_client: AsyncClient, limit: object
) -> None:
    response = await admin_client.put(LIMIT, json={"limit": limit})

    assert response.status_code == 422


@pytest.mark.parametrize("limit", [1, 1000])
async def test_limit_accepts_the_smallest_and_largest(
    admin_client: AsyncClient, limit: int
) -> None:
    response = await admin_client.put(LIMIT, json={"limit": limit})

    assert response.status_code == 200
