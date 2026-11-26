"""#46 (task #191): for a question, retrieval finds the most relevant pieces of our content that
apply to that student (their school; international-only content only if international), and
nothing when nothing is relevant. Checked on the seeded library."""

import time

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Task, User
from app.seed.loader import load_all
from app.services.knowledge import KnowledgeItem, load_knowledge, rank
from tests.helpers import complete_onboarding

MESSAGES = "/api/v1/assistant/conversation/messages"
SIN_QUESTION = "What do I need for my SIN?"
BUS_QUESTION = "How do I get a bus pass?"
STARTER_BUS_QUESTION = "Do I need a bus pass?"
PIZZA_QUESTION = "Best pizza in Halifax?"
# The story's limit for finding the content.
RETRIEVAL_SECONDS = 0.5


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


async def student(
    client: AsyncClient, db: AsyncSession, school: str, international: bool = True
) -> User:
    await complete_onboarding(client, school, international=international, home_country="IN")
    return await db.scalar(select(User).where(User.email == "student@dal.ca"))


async def retrieve(db: AsyncSession, user: User, question: str) -> list[KnowledgeItem]:
    return rank(await load_knowledge(db, user), question)


async def task(db: AsyncSession, slug: str) -> Task:
    return await db.scalar(select(Task).where(Task.slug == slug))


async def test_the_sin_question_finds_the_sin_documents(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db, "SMU")

    best = (await retrieve(db, user, SIN_QUESTION))[0]

    assert best.source.id == (await task(db, "sin")).id
    assert "Documents to bring: Passport, Study permit." in best.text


@pytest.mark.parametrize(
    ("school", "slug", "says"),
    [("DAL", "dal-upass", "fees include a transit pass"), ("SMU", "bus-pass", "transit pass")],
)
async def test_the_bus_pass_question_finds_the_students_own_schools_task(
    signed_in: AsyncClient, db: AsyncSession, school: str, slug: str, says: str
) -> None:
    user = await student(signed_in, db, school)

    best = (await retrieve(db, user, BUS_QUESTION))[0]

    assert best.source.id == (await task(db, slug)).id
    assert says in best.text


async def test_dal_and_smu_accounts_get_different_bus_pass_content(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    dal = await retrieve(db, await student(signed_in, db, "DAL"), BUS_QUESTION)
    smu = await retrieve(db, await student(signed_in, db, "SMU"), BUS_QUESTION)

    assert {item.source.id for item in dal}.isdisjoint(item.source.id for item in smu)


async def test_the_starter_bus_question_answers_dal_and_smu_differently(
    signed_in: AsyncClient,
) -> None:
    await complete_onboarding(signed_in, "DAL", international=True, home_country="IN")
    dal = await signed_in.post(MESSAGES, json={"question": STARTER_BUS_QUESTION})
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    smu = await signed_in.post(MESSAGES, json={"question": STARTER_BUS_QUESTION})

    dal_text, smu_text = dal.json()["answer"]["text"], smu.json()["answer"]["text"]
    assert "include" in dal_text
    assert dal_text != smu_text


async def test_a_domestic_student_never_gets_international_only_content(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db, "DAL", international=False)
    library = list(await db.scalars(select(Task)))
    international_only = {row.id for row in library if row.is_international_only}

    # Every task's own title is the question most likely to find it.
    found = {item.source.id for row in library for item in await retrieve(db, user, row.title)}

    assert international_only
    assert found.isdisjoint(international_only)


async def test_nothing_relevant_finds_nothing(signed_in: AsyncClient, db: AsyncSession) -> None:
    user = await student(signed_in, db, "SMU")

    assert await retrieve(db, user, PIZZA_QUESTION) == []


async def test_finding_the_content_takes_under_half_a_second(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await student(signed_in, db, "SMU")
    started = time.perf_counter()

    await retrieve(db, user, SIN_QUESTION)

    assert time.perf_counter() - started < RETRIEVAL_SECONDS
