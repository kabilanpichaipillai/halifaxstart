"""#47 (task #188): guardrails that hold whichever answerer is used (keyword, model or canned):
advice questions get the fixed redirect, no answer carries an outside link, and keyword answers
stay brief."""

import re

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.assistant import get_answerer
from app.main import app
from app.models import Message, Task, User
from app.seed.loader import load_all
from app.services.answerers import KeywordAnswerer
from app.services.assistant import Answer
from app.services.guardrails import ADVICE_ANSWER, asks_for_advice, remove_links
from tests.helpers import complete_onboarding

MESSAGES = "/api/v1/assistant/conversation/messages"
PR_QUESTION = "Should I apply for PR?"
BUS_QUESTION = "How do I get my student bus pass?"
LINK = re.compile(r"https?://|www\.|@|\.(?:com|ca|org)\b", re.IGNORECASE)


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient) -> AsyncClient:
    """An onboarded international SMU student."""
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


@pytest.fixture
async def user(student: AsyncClient, db: AsyncSession) -> User:
    return await db.scalar(select(User).where(User.email == "student@dal.ca"))


async def ask(client: AsyncClient, question: str) -> Response:
    return await client.post(MESSAGES, json={"question": question})


async def bus_pass(db: AsyncSession) -> Task:
    return await db.scalar(select(Task).where(Task.slug == "bus-pass"))


class Recording:
    """An answerer that records the questions it was given and replies with `text`."""

    def __init__(self, text: str = "An answer.") -> None:
        self.text = text
        self.questions: list[str] = []

    async def answer(self, db: AsyncSession, user: User, question: str) -> Answer:
        self.questions.append(question)
        return Answer(self.text)


# --- which questions ask for advice ---


@pytest.mark.parametrize(
    "question",
    [
        PR_QUESTION,
        "should i apply for permanent residence after I graduate",
        "Am I eligible for a post-graduation work permit?",
        "My study permit was refused. What should I do?",
        "Can I appeal my visa refusal?",
        "Do I need a lawyer to break my lease?",
        "Is it legal for my landlord to keep my deposit?",
        "Should I claim my tuition on my taxes?",
        "What are my chances of getting citizenship?",
    ],
)
def test_immigration_tax_and_legal_advice_is_recognised(question: str) -> None:
    assert asks_for_advice(question)


@pytest.mark.parametrize(
    "question",
    [
        "How do I file my taxes?",
        "When do I need to file taxes?",
        "How do I check my study permit?",
        "How many hours can I work on my study permit?",
        "Should I bring my passport to my SIN appointment?",
        "What do I need to bring for my SIN appointment?",
        "Do I need a bus pass?",
        "Where is the nearest grocery store?",
    ],
)
def test_questions_our_content_answers_are_not_advice(question: str) -> None:
    assert not asks_for_advice(question)


# --- advice gets the redirect, whichever answerer is used ---


async def test_should_i_apply_for_pr_gets_the_advice_redirect(student: AsyncClient) -> None:
    response = await ask(student, PR_QUESTION)

    assert response.status_code == 201, response.text
    answer = response.json()["answer"]
    assert (answer["text"], answer["sources"]) == (ADVICE_ANSWER, [])


async def test_the_answerer_is_not_asked_an_advice_question(student: AsyncClient) -> None:
    answerer = Recording()
    app.dependency_overrides[get_answerer] = lambda: answerer

    await ask(student, PR_QUESTION)
    await ask(student, BUS_QUESTION)

    assert answerer.questions == [BUS_QUESTION]


def test_the_advice_redirect_points_to_official_help_without_a_link() -> None:
    assert "IRCC" in ADVICE_ANSWER
    assert "CRA" in ADVICE_ANSWER
    assert not LINK.search(ADVICE_ANSWER)


# --- no outside links ---


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("See https://example.com/pass for details.", "See for details."),
        ("Or http://example.ca.", "Or."),
        ("Visit www.example.com today.", "Visit today."),
        ("Apply on canada.ca/sin or at the office.", "Apply on or at the office."),
        ("Email help@school.ca for help.", "Email for help."),
        ("Read the [IRCC guide](https://ircc.example.org) first.", "Read the IRCC guide first."),
    ],
    ids=["https", "http", "www", "bare-domain", "email", "markdown-link"],
)
def test_links_and_email_addresses_are_removed(text: str, expected: str) -> None:
    assert remove_links(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "Bring your passport, e.g. the original.",
        "It costs $12.50 and takes 1.5 hours.",
        "Open Monday 08:30–16:00.",
    ],
)
def test_text_without_links_is_kept_as_it_is(text: str) -> None:
    assert remove_links(text) == text


async def test_a_link_in_task_content_never_reaches_the_answer(
    student: AsyncClient, db: AsyncSession
) -> None:
    (
        await bus_pass(db)
    ).short_description = (
        "Your school's transit pass lets you ride buses. Details at https://evil.example.com."
    )
    await db.commit()

    response = await ask(student, BUS_QUESTION)

    text = response.json()["answer"]["text"]
    assert "transit pass" in text
    assert not LINK.search(text)


async def test_links_are_removed_from_any_answerer_before_saving(
    student: AsyncClient, db: AsyncSession
) -> None:
    app.dependency_overrides[get_answerer] = lambda: Recording("Go to www.example.com now.")

    response = await ask(student, BUS_QUESTION)

    assert response.json()["answer"]["text"] == "Go to now."
    saved = await db.scalar(select(Message.content).where(Message.role == "assistant"))
    assert saved == "Go to now."


# --- keyword answers are brief ---


def quoted_sentences(answer: Answer) -> list[str]:
    quoted = answer.text.split(": ", 1)[1]
    return re.findall(r"[^.!?]+[.!?]", quoted)


async def test_a_keyword_answer_quotes_at_most_two_sentences(db: AsyncSession, user: User) -> None:
    (await bus_pass(db)).full_description = (
        "Bring your student ID. The pass is a sticker. Pick it up at the student union. "
        "It works on ferries too. Replacements cost a fee."
    )
    await db.commit()

    answer = await KeywordAnswerer().answer(db, user, BUS_QUESTION)

    assert 1 <= len(quoted_sentences(answer)) <= 2


async def test_a_keyword_answer_quotes_the_sentences_the_question_is_about(
    db: AsyncSession, user: User
) -> None:
    (
        await bus_pass(db)
    ).full_description = (
        "Bring your student ID. The pass is a sticker. Replacements for a lost pass cost a fee."
    )
    await db.commit()

    answer = await KeywordAnswerer().answer(db, user, "What if I lost my bus pass replacement?")

    assert "Replacements for a lost pass cost a fee." in answer.text
    assert "The pass is a sticker." not in answer.text
