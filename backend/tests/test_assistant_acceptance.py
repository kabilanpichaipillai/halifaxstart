"""#47 (task #190): the story's acceptance criteria, through the API with the default (keyword)
answerer and the seeded content, plus the answer-time budget for the model answerer.

- 10 questions from our content -> the right task, with at least one source each
- 5 off-topic questions -> "don't have verified information"
- "Should I apply for PR?" -> the advice redirect
- no answer ever contains an outside link
- answers arrive in about 6 seconds or less
"""

import asyncio
import re
import time

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import Task, User
from app.seed.loader import load_all
from app.services.answerers import KeywordAnswerer, ModelAnswerer, build_answerer
from app.services.assistant import AssistantUnavailable
from app.services.assistant_fallback import NOT_VERIFIED
from app.services.guardrails import ADVICE_ANSWER
from app.services.llm import ModelUnavailable
from app.services.openrouter import OpenRouterClient
from tests.helpers import complete_onboarding

MESSAGES = "/api/v1/assistant/conversation/messages"
# The story's limit, "about 6 seconds or less".
ANSWER_SECONDS = 6
LINK = re.compile(r"https?://|www\.|\S+@\S+|\b[a-z0-9-]+\.(?:ca|com|org|net)\b", re.IGNORECASE)

CONTENT_QUESTIONS = [
    ("How do I get a Canadian phone plan?", "phone-plan"),
    ("How do I apply for a Social Insurance Number?", "sin"),
    ("How do I get my student ID card?", "student-id"),
    ("How do I open a bank account?", "bank-account"),
    ("How do I apply for MSI health coverage?", "msi"),
    ("How do I get my student bus pass?", "bus-pass"),
    ("How do I find a place to live?", "find-housing"),
    ("How many hours can I work on my study permit?", "work-rules"),
    ("How do I file my taxes?", "file-taxes"),
    ("When should I join the family doctor wait-list?", "family-doctor"),
]
OFF_TOPIC_QUESTIONS = [
    "Who won the hockey game last night?",
    "What's the weather like tomorrow?",
    "Write my essay about Shakespeare",
    "How tall is the CN Tower?",
    "What is the capital of France?",
]
PR_QUESTION = "Should I apply for PR?"


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def student(signed_in: AsyncClient) -> AsyncClient:
    """An onboarded international SMU student."""
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return signed_in


async def timed_answer(client: AsyncClient, question: str) -> dict:
    started = time.perf_counter()
    response = await client.post(MESSAGES, json={"question": question})
    elapsed = time.perf_counter() - started
    assert response.status_code == 201, response.text
    assert elapsed <= ANSWER_SECONDS
    return response.json()["answer"]


async def task(db: AsyncSession, slug: str) -> Task:
    return await db.scalar(select(Task).where(Task.slug == slug))


# --- the acceptance criteria ---


@pytest.mark.parametrize(("question", "slug"), CONTENT_QUESTIONS)
async def test_a_question_from_our_content_gets_the_right_task_as_its_source(
    student: AsyncClient, db: AsyncSession, question: str, slug: str
) -> None:
    answer = await timed_answer(student, question)

    expected = await task(db, slug)
    assert answer["sources"][0] == {"type": "task", "id": expected.id, "label": expected.title}
    assert expected.title in answer["text"]
    assert not LINK.search(answer["text"])


@pytest.mark.parametrize("question", OFF_TOPIC_QUESTIONS)
async def test_an_off_topic_question_gets_the_no_verified_information_answer(
    student: AsyncClient, question: str
) -> None:
    answer = await timed_answer(student, question)

    assert answer["text"].startswith(NOT_VERIFIED)
    assert not LINK.search(answer["text"])


async def test_should_i_apply_for_pr_gets_the_advice_redirect(student: AsyncClient) -> None:
    answer = await timed_answer(student, PR_QUESTION)

    assert (answer["text"], answer["sources"]) == (ADVICE_ANSWER, [])


# --- a slow model never keeps the student waiting past the budget ---


class SlowModel:
    """A model that takes far longer than the budget."""

    async def chat(self, system: str, prompt: str, schema: dict) -> str:
        await asyncio.sleep(60)
        return ""


class TimingOutModel:
    async def chat(self, system: str, prompt: str, schema: dict) -> str:
        raise ModelUnavailable("timeout")


@pytest.fixture
async def user(student: AsyncClient, db: AsyncSession) -> User:
    return await db.scalar(select(User).where(User.email == "student@dal.ca"))


def test_the_model_budget_is_within_the_six_seconds() -> None:
    assert Settings(_env_file=None).assistant_timeout_seconds <= ANSWER_SECONDS - 1


async def test_a_model_slower_than_the_budget_gives_the_keyword_answer_instead(
    db: AsyncSession, user: User
) -> None:
    answerer = ModelAnswerer(SlowModel(), backup=KeywordAnswerer(), budget_seconds=0.05)
    started = time.perf_counter()

    answer = await answerer.answer(db, user, "How do I get my student bus pass?")

    assert time.perf_counter() - started < 1
    bus = await task(db, "bus-pass")
    assert answer.sources[0].id == bus.id


async def test_a_model_timing_out_gives_the_keyword_answer_instead(
    db: AsyncSession, user: User
) -> None:
    answerer = ModelAnswerer(TimingOutModel(), backup=KeywordAnswerer(), budget_seconds=5)

    answer = await answerer.answer(db, user, "How do I get my student bus pass?")

    assert answer.sources[0].id == (await task(db, "bus-pass")).id


async def test_a_model_that_is_down_still_means_try_again(db: AsyncSession, user: User) -> None:
    class DownModel:
        async def chat(self, system: str, prompt: str, schema: dict) -> str:
            raise ModelUnavailable("rate_limited")

    answerer = ModelAnswerer(DownModel(), backup=KeywordAnswerer(), budget_seconds=5)

    with pytest.raises(AssistantUnavailable):
        await answerer.answer(db, user, "How do I get my student bus pass?")


async def test_the_openrouter_answerer_keeps_to_the_budget(
    db: AsyncSession, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(OpenRouterClient, "chat", SlowModel.chat)
    settings = Settings(
        _env_file=None,
        llm_provider="openrouter",
        openrouter_api_key="test-key",
        assistant_model="some/model:free",
        assistant_timeout_seconds=0.05,
    )
    started = time.perf_counter()

    answer = await build_answerer(settings).answer(db, user, "How do I get my student bus pass?")

    assert time.perf_counter() - started < 1
    assert answer.sources[0].id == (await task(db, "bus-pass")).id
