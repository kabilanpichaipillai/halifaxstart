"""#47 (task #189): a question without a verified answer gets a fallback naming who can help
(it depends on the student's school and whether they are international), and is saved for
admins in assistant_unanswered_log (A7, #52)."""

from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import func, inspect, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.assistant import get_answerer
from app.main import app
from app.models import AssistantUnansweredLog, Place, Task, User
from app.seed.loader import load_all
from app.services.answerers import KeywordAnswerer
from app.services.assistant import FALLBACK_ANSWER, AssistantUnavailable, ask
from tests.helpers import complete_onboarding

MESSAGES = "/api/v1/assistant/conversation/messages"
PIZZA = "What is the best pizza in Halifax?"
NOT_VERIFIED = "I don't have verified information on that."
SMU = "Saint Mary's University"


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


async def onboard(client: AsyncClient, school: str = "SMU", international: bool = True) -> None:
    await complete_onboarding(client, school, international=international, home_country="IN")


async def answer_to(client: AsyncClient, question: str = PIZZA) -> dict:
    response = await client.post(MESSAGES, json={"question": question})
    assert response.status_code == 201, response.text
    return response.json()["answer"]


async def office_task(db: AsyncSession) -> Task:
    return await db.scalar(select(Task).where(Task.slug == "international-office"))


async def give_the_office_a_place(db: AsyncSession, active: bool = True) -> Place:
    place = Place(
        slug="smu-international-centre",
        name="SMU International Centre",
        type="school_office",
        phone="902-555-0100",
        is_active=active,
    )
    db.add(place)
    await db.flush()
    (await office_task(db)).place_id = place.id
    await db.commit()
    return place


async def log_rows(db: AsyncSession) -> list[AssistantUnansweredLog]:
    query = select(AssistantUnansweredLog).order_by(AssistantUnansweredLog.id)
    return list(await db.scalars(query))


async def student(db: AsyncSession) -> User:
    return await db.scalar(select(User).where(User.email == "student@dal.ca"))


# --- the fallback names who can help ---


async def test_an_international_student_is_sent_to_their_international_office(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await onboard(signed_in)

    answer = await answer_to(signed_in)

    task = await office_task(db)
    assert answer["text"] == (
        f"{NOT_VERIFIED} Your international student office at {SMU} can help."
    )
    assert answer["sources"] == [{"type": "task", "id": task.id, "label": task.title}]


async def test_the_offices_place_gives_its_name_and_phone_and_a_chip(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    place = await give_the_office_a_place(db)
    await onboard(signed_in)

    answer = await answer_to(signed_in)

    assert answer["text"] == (
        f"{NOT_VERIFIED} Your international student office can help: "
        "SMU International Centre, 902-555-0100."
    )
    assert {"type": "place", "id": place.id, "label": place.name} in answer["sources"]


async def test_an_inactive_place_is_not_named(signed_in: AsyncClient, db: AsyncSession) -> None:
    await give_the_office_a_place(db, active=False)
    await onboard(signed_in)

    answer = await answer_to(signed_in)

    assert "SMU International Centre" not in answer["text"]
    assert all(source["type"] == "task" for source in answer["sources"])


async def test_a_domestic_student_is_sent_to_student_services(signed_in: AsyncClient) -> None:
    await onboard(signed_in, international=False)

    answer = await answer_to(signed_in)

    assert answer["text"] == f"{NOT_VERIFIED} Student services at {SMU} can help."
    assert answer["sources"] == []


async def test_with_school_other_the_office_is_your_schools(signed_in: AsyncClient) -> None:
    await onboard(signed_in, school="Other")

    answer = await answer_to(signed_in)

    assert answer["text"] == f"{NOT_VERIFIED} Your school's international student office can help."


async def test_before_onboarding_the_fallback_is_the_general_one(signed_in: AsyncClient) -> None:
    answer = await answer_to(signed_in)

    assert (answer["text"], answer["sources"]) == (FALLBACK_ANSWER, [])
    assert FALLBACK_ANSWER == f"{NOT_VERIFIED} Your school's international student office can help."


# --- the question is saved for admins ---


async def test_an_unanswered_question_is_saved_for_admins(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await onboard(signed_in)

    await answer_to(signed_in)

    (row,) = await log_rows(db)
    assert row.question_text == PIZZA
    assert row.normalized_query == "what is the best pizza in halifax"
    assert row.student_type == "international"
    assert row.occurrence_count == 1
    assert row.last_asked_at is not None
    assert row.is_addressed is False


async def test_the_log_never_says_who_asked() -> None:
    columns = {column.name for column in inspect(AssistantUnansweredLog).columns}

    assert "user_id" not in columns


async def test_the_same_question_asked_again_is_counted_on_one_row(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await onboard(signed_in)
    user = await student(db)
    first = datetime(2026, 11, 20, 15, 0, tzinfo=UTC)
    later = first + timedelta(days=2)

    await ask(db, user, PIZZA, KeywordAnswerer(), now=first)
    await ask(db, user, "  what is the BEST pizza in   halifax ", KeywordAnswerer(), now=later)

    (row,) = await log_rows(db)
    assert row.occurrence_count == 2
    assert row.last_asked_at == later.replace(tzinfo=None)
    assert row.question_text == PIZZA


async def test_an_addressed_question_asked_again_is_open_again(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await onboard(signed_in)
    await answer_to(signed_in)
    (row,) = await log_rows(db)
    row.is_addressed = True
    await db.commit()

    await answer_to(signed_in)

    await db.refresh(row)
    assert (row.occurrence_count, row.is_addressed) == (2, False)


async def test_each_student_type_has_its_own_row(signed_in: AsyncClient, db: AsyncSession) -> None:
    await onboard(signed_in)
    await answer_to(signed_in)
    await onboard(signed_in, international=False)
    await answer_to(signed_in)

    assert [row.student_type for row in await log_rows(db)] == ["international", "domestic"]


async def test_before_onboarding_the_student_type_is_unknown(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await answer_to(signed_in)

    assert [row.student_type for row in await log_rows(db)] == ["unknown"]


@pytest.mark.parametrize(
    "question",
    ["Do I need a bus pass?", "How do I get my student bus pass?", "Should I apply for PR?"],
    ids=["starter", "keyword-answer", "advice"],
)
async def test_answered_and_advice_questions_are_not_logged(
    signed_in: AsyncClient, db: AsyncSession, question: str
) -> None:
    await onboard(signed_in)

    await answer_to(signed_in, question)

    assert await log_rows(db) == []


async def test_refused_questions_are_not_logged(signed_in: AsyncClient, db: AsyncSession) -> None:
    await onboard(signed_in)

    response = await signed_in.post(MESSAGES, json={"question": "My SIN is 123 456 789"})

    assert response.status_code == 422
    assert await log_rows(db) == []


class _NoAnswer:
    async def answer(self, db: AsyncSession, user: User, question: str):
        raise AssistantUnavailable("down")


async def test_a_question_the_model_could_not_answer_is_not_logged(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await onboard(signed_in)
    app.dependency_overrides[get_answerer] = _NoAnswer

    response = await signed_in.post(MESSAGES, json={"question": PIZZA})

    assert response.status_code == 503
    assert await db.scalar(select(func.count()).select_from(AssistantUnansweredLog)) == 0
