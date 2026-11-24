"""#170 / #57: the Ask page's conversation is kept on the server
(contract: frontend/src/api/httpAssistantApi.js)."""

from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Conversation, Message, Place, Task
from app.seed.loader import load_all
from app.services.assistant import FALLBACK_ANSWER, MAX_QUESTION_LENGTH
from tests.conftest import Outbox
from tests.helpers import complete_onboarding, log_in, sign_up, token_from, verify

CONVERSATION = "/api/v1/assistant/conversation"
MESSAGES = "/api/v1/assistant/conversation/messages"
NEW_CONVERSATION = "/api/v1/assistant/conversations"

SIN_QUESTION = "What do I need to bring for my SIN appointment?"
BUS_QUESTION = "Do I need a bus pass?"
MESSAGE_FIELDS = {"id", "role", "text", "created_at", "sources"}


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient) -> AsyncClient:
    """An onboarded international SMU student."""
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


async def ask(client: AsyncClient, question: str) -> Response:
    return await client.post(MESSAGES, json={"question": question})


async def conversation(client: AsyncClient) -> dict[str, Any]:
    response = await client.get(CONVERSATION)
    assert response.status_code == 200, response.text
    return response.json()


async def count(db: AsyncSession, model: type) -> int:
    return await db.scalar(select(func.count()).select_from(model))


async def task(db: AsyncSession, slug: str) -> Task:
    return await db.scalar(select(Task).where(Task.slug == slug))


def task_source(row: Task) -> dict[str, Any]:
    return {"type": "task", "id": row.id, "label": row.title}


# --- reading and keeping the conversation ---


async def test_a_student_who_never_asked_has_an_empty_conversation_and_no_rows(
    student: AsyncClient, db: AsyncSession
) -> None:
    assert await conversation(student) == {"id": None, "messages": []}
    assert await count(db, Conversation) == 0


async def test_asking_returns_the_saved_question_and_answer(student: AsyncClient) -> None:
    response = await ask(student, BUS_QUESTION)

    assert response.status_code == 201, response.text
    body = response.json()
    assert set(body["question"]) == MESSAGE_FIELDS
    assert body["question"]["role"] == "student"
    assert body["question"]["text"] == BUS_QUESTION
    assert body["question"]["sources"] == []
    assert body["answer"]["role"] == "assistant"
    assert body["answer"]["text"]


async def test_the_conversation_comes_back_in_order_after_signing_in_again(
    student: AsyncClient,
) -> None:
    first = (await ask(student, SIN_QUESTION)).json()
    second = (await ask(student, BUS_QUESTION)).json()

    # Close the browser, come back later: a new session for the same student.
    student.cookies.clear()
    assert (await log_in(student)).status_code == 200

    body = await conversation(student)
    assert body["id"] is not None
    assert body["messages"] == [
        first["question"],
        first["answer"],
        second["question"],
        second["answer"],
    ]


async def test_a_new_conversation_starts_empty_and_keeps_the_old_one(
    student: AsyncClient, db: AsyncSession
) -> None:
    await ask(student, BUS_QUESTION)
    old_id = (await conversation(student))["id"]

    response = await student.post(NEW_CONVERSATION)

    assert response.status_code == 201, response.text
    new = response.json()
    assert new["messages"] == []
    assert new["id"] != old_id
    assert await conversation(student) == new
    # The old conversation isn't deleted.
    assert await count(db, Conversation) == 2
    assert await count(db, Message) == 2


async def test_questions_after_new_conversation_go_into_the_new_one(student: AsyncClient) -> None:
    await ask(student, BUS_QUESTION)
    await student.post(NEW_CONVERSATION)

    await ask(student, SIN_QUESTION)

    texts = [message["text"] for message in (await conversation(student))["messages"]]
    assert texts[0] == SIN_QUESTION
    assert len(texts) == 2


async def test_each_student_only_sees_their_own_conversation(
    student: AsyncClient, outbox: Outbox
) -> None:
    await ask(student, BUS_QUESTION)
    student.cookies.clear()
    other = "other@dal.ca"
    assert (await sign_up(student, email=other)).status_code == 201
    assert (await verify(student, token_from(outbox.messages[-1]))).status_code == 200
    assert (await log_in(student, email=other)).status_code == 200

    assert await conversation(student) == {"id": None, "messages": []}


# --- who may use it ---


@pytest.mark.parametrize(
    ("method", "path"),
    [("GET", CONVERSATION), ("POST", MESSAGES), ("POST", NEW_CONVERSATION)],
)
async def test_signed_out_visitors_get_401(client: AsyncClient, method: str, path: str) -> None:
    response = await client.request(method, path, json={"question": BUS_QUESTION})

    assert response.status_code == 401


async def test_unverified_students_get_403(client: AsyncClient) -> None:
    assert (await sign_up(client)).status_code == 201

    assert (await client.get(CONVERSATION)).status_code == 403


# --- what a question may be ---


@pytest.mark.parametrize(
    "question",
    ["", "   ", "a" * (MAX_QUESTION_LENGTH + 1)],
    ids=["empty", "only-spaces", "one-over-the-limit"],
)
async def test_blank_or_too_long_questions_get_422_and_nothing_is_saved(
    student: AsyncClient, db: AsyncSession, question: str
) -> None:
    assert (await ask(student, question)).status_code == 422
    assert await count(db, Message) == 0


async def test_a_question_exactly_at_the_limit_is_accepted(student: AsyncClient) -> None:
    assert MAX_QUESTION_LENGTH == 500
    assert (await ask(student, "a" * MAX_QUESTION_LENGTH)).status_code == 201


async def test_surrounding_spaces_are_trimmed_before_saving(student: AsyncClient) -> None:
    body = (await ask(student, f"  {BUS_QUESTION}  ")).json()

    assert body["question"]["text"] == BUS_QUESTION


@pytest.mark.parametrize(
    "question",
    ["My SIN is 123456789", "is 123 456 789 right?", "123-456-789 is my number"],
)
async def test_a_question_with_a_sin_is_refused_and_never_stored(
    student: AsyncClient, db: AsyncSession, question: str
) -> None:
    response = await ask(student, question)

    assert response.status_code == 422
    assert "SIN" in response.json()["detail"]
    assert await count(db, Message) == 0
    assert await count(db, Conversation) == 0


# --- answers and their sources ---


async def test_a_starter_answer_cites_the_task_by_its_real_id(
    student: AsyncClient, db: AsyncSession
) -> None:
    answer = (await ask(student, SIN_QUESTION)).json()["answer"]

    assert answer["sources"][0] == task_source(await task(db, "sin"))


def task_sources(answer: dict) -> list[dict]:
    """The task chips only: the seeded Service Canada place is cited for every student."""
    return [source for source in answer["sources"] if source["type"] == "task"]


@pytest.mark.parametrize("active", [True, False], ids=["active", "deactivated"])
async def test_a_place_is_cited_only_while_it_is_active(
    student: AsyncClient, db: AsyncSession, active: bool
) -> None:
    place = await db.scalar(select(Place).where(Place.slug == "service-canada-halifax"))
    place.is_active = active
    await db.commit()

    answer = (await ask(student, SIN_QUESTION)).json()["answer"]

    place_chip = {"type": "place", "id": place.id, "label": place.name}
    assert (place_chip in answer["sources"]) is active


async def test_only_tasks_on_the_students_checklist_are_cited(
    student: AsyncClient, db: AsyncSession
) -> None:
    # An SMU student has the student bus pass task, not Dal's U-Pass.
    answer = (await ask(student, BUS_QUESTION)).json()["answer"]

    assert answer["sources"] == [task_source(await task(db, "bus-pass"))]


async def test_international_only_tasks_are_not_cited_for_a_domestic_student(
    signed_in: AsyncClient,
) -> None:
    await complete_onboarding(signed_in, "SMU", international=False)

    answer = (await ask(signed_in, SIN_QUESTION)).json()["answer"]

    assert task_sources(answer) == []


async def test_before_onboarding_answers_come_without_task_sources(
    signed_in: AsyncClient,
) -> None:
    response = await ask(signed_in, SIN_QUESTION)

    assert response.status_code == 201
    assert task_sources(response.json()["answer"]) == []


async def test_other_questions_get_the_fallback_without_sources(student: AsyncClient) -> None:
    answer = (await ask(student, "What is the best pizza in Halifax?")).json()["answer"]

    assert answer == {**answer, "text": FALLBACK_ANSWER, "sources": []}
