"""#47: answers from a language model (OpenRouter), grounded in the student's verified checklist
content. When the model can't give a usable answer the student gets a 503 and can Retry."""

import json
from datetime import date, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.assistant import get_answerer
from app.core.config import Settings
from app.main import app
from app.models import Place, StudentTaskState, Task, User
from app.schemas.assistant import SourceRef
from app.seed.loader import load_all
from app.services.answerers import (
    ADVICE_ANSWER,
    KeywordAnswerer,
    ModelAnswerer,
    build_answerer,
)
from app.services.assistant import (
    FALLBACK_ANSWER,
    Answer,
    AssistantUnavailable,
)
from app.services.canned_answers import CannedAnswerer, canned_answer_for
from app.services.knowledge import load_knowledge
from app.services.llm import ModelUnavailable
from app.services.onboarding import today_in_halifax
from tests.helpers import complete_onboarding

BUS_QUESTION = "How do I get my student bus pass?"
PIZZA_QUESTION = "What is the best pizza in Halifax?"


class FakeModel:
    """Stands in for the language model: returns `reply` (or raises `error`) and records each
    prompt."""

    def __init__(self, reply: dict | str | None = None, error: Exception | None = None) -> None:
        self.reply = json.dumps(reply) if isinstance(reply, dict) else reply
        self.error = error
        self.prompts: list[str] = []

    async def chat(self, system: str, prompt: str, schema: dict) -> str:
        self.prompts.append(prompt)
        if self.error:
            raise self.error
        return self.reply or ""


@pytest.fixture(autouse=True)
async def seeded(db: AsyncSession) -> None:
    await load_all(db)


@pytest.fixture
async def user(signed_in: AsyncClient, db: AsyncSession) -> User:
    """An onboarded international SMU student."""
    await complete_onboarding(signed_in, "SMU", international=True, home_country="IN")
    return await db.scalar(select(User).where(User.email == "student@dal.ca"))


async def task(db: AsyncSession, slug: str) -> Task:
    return await db.scalar(select(Task).where(Task.slug == slug))


def source(row: Task) -> SourceRef:
    return SourceRef(type="task", id=row.id, label=row.title)


def model_answerer(model: FakeModel) -> ModelAnswerer:
    return ModelAnswerer(model)


# --- what the assistant may know about ---


async def test_knowledge_is_the_students_visible_tasks_only(db: AsyncSession, user: User) -> None:
    labels = {item.source.label for item in await load_knowledge(db, user)}

    assert "Get your student bus pass" in labels
    assert "Activate your Dal U-Pass" not in labels  # Dal only; this student is at SMU


async def text_of(db: AsyncSession, user: User, label: str) -> str:
    (text,) = [i.text for i in await load_knowledge(db, user) if i.source.label == label]
    return text


async def test_a_task_says_when_it_is_due(db: AsyncSession, user: User) -> None:
    # MSI is due 31 days after arrival; this student arrives today.
    due = today_in_halifax() + timedelta(days=31)

    text = await text_of(db, user, "Apply for MSI health coverage")

    assert f"Due date: {due:%B} {due.day}, {due.year}." in text


async def test_a_task_without_a_deadline_has_no_due_date(db: AsyncSession, user: User) -> None:
    no_deadline = await db.scalar(
        select(Task).where(Task.deadline_type == "none", Task.is_international_only.is_(False))
    )

    assert "Due date" not in await text_of(db, user, no_deadline.title)


async def test_the_time_is_how_long_the_task_takes_the_student(
    db: AsyncSession, user: User
) -> None:
    # "Takes about 40 minutes" was read by the model as MSI's processing time.
    text = await text_of(db, user, "Apply for MSI health coverage")

    assert "Doing this task yourself takes about 40 minutes." in text
    assert "Takes about" not in text


async def test_personal_tasks_are_never_part_of_the_knowledge(db: AsyncSession, user: User) -> None:
    db.add(StudentTaskState(user_id=user.id, is_personal=True, custom_title="Call grandma"))
    await db.commit()

    texts = " ".join(f"{i.source.label} {i.text}" for i in await load_knowledge(db, user))

    assert "grandma" not in texts


async def test_active_places_of_visible_tasks_are_included(db: AsyncSession, user: User) -> None:
    open_place = Place(slug="sc", name="Service Canada Centre", type="government", is_active=True)
    closed = Place(slug="old", name="Old Office", type="government", is_active=False)
    db.add_all([open_place, closed])
    await db.flush()
    (await task(db, "sin")).place_id = open_place.id
    (await task(db, "bank-account")).place_id = closed.id
    await db.commit()

    places = [i.source for i in await load_knowledge(db, user) if i.source.type == "place"]

    assert places == [SourceRef(type="place", id=open_place.id, label="Service Canada Centre")]


# --- what the assistant knows about an office (hours, closures) ---

TODAY = date(2026, 11, 23)
WEEKDAY = [{"opens": "08:30", "closes": "16:00"}]
WEEK = {day: WEEKDAY for day in ("mon", "tue", "wed", "thu", "fri")} | {"sat": [], "sun": []}


async def office_text(db: AsyncSession, user: User, **place: object) -> str:
    """The knowledge text of a Service Canada office linked to the student's SIN task."""
    office = Place(slug="sc", name="Service Canada Centre", type="government", **place)
    db.add(office)
    await db.flush()
    (await task(db, "sin")).place_id = office.id
    await db.commit()
    (text,) = [
        i.text
        for i in await load_knowledge(db, user, today=TODAY)
        if i.source == SourceRef(type="place", id=office.id, label="Service Canada Centre")
    ]
    return text


async def test_an_office_lists_its_hours_for_every_day(db: AsyncSession, user: User) -> None:
    text = await office_text(db, user, operating_hours=WEEK)

    assert (
        "Hours: Monday 08:30–16:00; Tuesday 08:30–16:00; Wednesday 08:30–16:00; "
        "Thursday 08:30–16:00; Friday 08:30–16:00; Saturday closed; Sunday closed."
    ) in text


async def test_a_day_with_a_lunch_break_lists_both_periods(db: AsyncSession, user: User) -> None:
    split = [{"opens": "08:30", "closes": "12:00"}, {"opens": "13:00", "closes": "16:00"}]

    text = await office_text(db, user, operating_hours={"mon": split})

    assert "Hours: Monday 08:30–12:00 and 13:00–16:00." in text


async def test_an_office_without_hours_says_nothing_about_hours(
    db: AsyncSession, user: User
) -> None:
    # No hours is unknown, not closed, so the model mustn't be told it is closed.
    text = await office_text(db, user, address="1 Test Street", operating_hours={})

    assert "Hours" not in text
    assert "closed" not in text


async def test_an_office_lists_its_typical_wait(db: AsyncSession, user: User) -> None:
    text = await office_text(db, user, typical_wait_minutes=30)

    assert "Typical wait: 30 minutes." in text


@pytest.mark.parametrize(
    ("days_away", "listed"),
    [(-1, False), (0, True), (60, True), (61, False)],
    ids=["yesterday", "today", "last-day-in-window", "too-far-ahead"],
)
async def test_only_closures_in_the_next_60_days_are_listed(
    db: AsyncSession, user: User, days_away: int, listed: bool
) -> None:
    day = TODAY + timedelta(days=days_away)
    closures = [{"date": day.isoformat(), "name": "Test Holiday"}]

    text = await office_text(db, user, operating_hours=WEEK, holiday_closures=closures)

    assert (f"Closed on: Test Holiday ({day:%B} {day.day}, {day.year})." in text) is listed


async def test_before_onboarding_there_is_no_knowledge(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    student = await db.scalar(select(User).where(User.email == "student@dal.ca"))

    assert await load_knowledge(db, student) == []


# --- keyword answers (the fallback) ---


async def test_keyword_answer_quotes_and_cites_the_matching_task(
    db: AsyncSession, user: User
) -> None:
    answer = await KeywordAnswerer().answer(db, user, BUS_QUESTION)

    bus = await task(db, "bus-pass")
    assert answer.sources == [source(bus)]
    assert bus.title in answer.text


async def test_keyword_answer_without_a_match_is_the_fallback(db: AsyncSession, user: User) -> None:
    assert await KeywordAnswerer().answer(db, user, PIZZA_QUESTION) == Answer(FALLBACK_ANSWER)


# --- model answers ---


async def test_the_model_answer_keeps_only_sources_it_was_given(
    db: AsyncSession, user: User
) -> None:
    bus = await task(db, "bus-pass")
    model = FakeModel(
        {
            "kind": "answered",
            "answer": "Pick it up at the student union.",
            "sources": [f"task:{bus.id}", "task:9999", "place:9999"],
        }
    )

    answer = await model_answerer(model).answer(db, user, BUS_QUESTION)

    assert answer == Answer("Pick it up at the student union.", [source(bus)])


async def test_links_in_a_model_answer_are_removed(db: AsyncSession, user: User) -> None:
    model = FakeModel(
        {
            "kind": "answered",
            "answer": "See https://example.com/pass or www.example.com for details.",
            "sources": [f"task:{(await task(db, 'bus-pass')).id}"],
        }
    )

    answer = await model_answerer(model).answer(db, user, BUS_QUESTION)

    assert "http" not in answer.text
    assert "www." not in answer.text


async def test_the_model_sees_the_question_and_the_students_tasks(
    db: AsyncSession, user: User
) -> None:
    # #45: every visible item, not only keyword matches, so the model can match by meaning.
    model = FakeModel({"kind": "no_info", "answer": "", "sources": []})

    await model_answerer(model).answer(db, user, BUS_QUESTION)

    (prompt,) = model.prompts
    assert BUS_QUESTION in prompt
    assert "Get your student bus pass" in prompt
    assert "Open a bank account" in prompt


async def test_no_information_from_the_model_gives_the_fallback_text(
    db: AsyncSession, user: User
) -> None:
    model = FakeModel({"kind": "no_info", "answer": "Not sure.", "sources": []})

    assert await model_answerer(model).answer(db, user, BUS_QUESTION) == Answer(FALLBACK_ANSWER)


async def test_advice_questions_get_the_fixed_redirect(db: AsyncSession, user: User) -> None:
    model = FakeModel({"kind": "advice", "answer": "You should appeal.", "sources": []})

    assert await model_answerer(model).answer(db, user, BUS_QUESTION) == Answer(ADVICE_ANSWER)


@pytest.mark.parametrize(
    "model",
    [
        FakeModel(error=ModelUnavailable("down")),
        FakeModel("this is not json"),
        FakeModel({"kind": "answered", "answer": "   ", "sources": []}),
        FakeModel({"kind": "guess", "answer": "Maybe.", "sources": []}),
    ],
    ids=["rate-limited-or-down", "not-json", "empty-answer", "unknown-kind"],
)
async def test_an_unusable_model_reply_means_the_assistant_is_unavailable(
    db: AsyncSession, user: User, model: FakeModel
) -> None:
    with pytest.raises(AssistantUnavailable):
        await model_answerer(model).answer(db, user, BUS_QUESTION)


async def test_json_wrapped_in_a_code_fence_is_still_read(db: AsyncSession, user: User) -> None:
    # Free models without structured outputs often reply like this.
    fenced = '```json\n{"kind": "advice", "answer": "", "sources": []}\n```'

    assert await model_answerer(FakeModel(fenced)).answer(db, user, BUS_QUESTION) == Answer(
        ADVICE_ANSWER
    )


async def test_a_model_answer_citing_nothing_verified_is_the_fallback(
    db: AsyncSession, user: User
) -> None:
    # #45: the model now sees every item, so an answer must name the items it used; one that
    # cites none (or only ids it wasn't given) is a guess.
    model = FakeModel({"kind": "answered", "answer": "Ask at the desk.", "sources": ["task:9999"]})

    answer = await model_answerer(model).answer(db, user, BUS_QUESTION)

    assert answer == Answer(FALLBACK_ANSWER)


async def test_the_model_is_not_asked_before_onboarding(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    student = await db.scalar(select(User).where(User.email == "student@dal.ca"))
    model = FakeModel({"kind": "answered", "answer": "Pizza Corner!", "sources": []})

    answer = await model_answerer(model).answer(db, student, PIZZA_QUESTION)

    assert model.prompts == []
    assert answer == Answer(FALLBACK_ANSWER)


# --- choosing the answerer ---


def settings(provider: str, **openrouter: str) -> Settings:
    return Settings(_env_file=None, llm_provider=provider, **openrouter)


STARTER_QUESTION = "Where is the nearest Service Canada?"


@pytest.fixture
def openrouter_model(monkeypatch: pytest.MonkeyPatch) -> FakeModel:
    """The model build_answerer gets for a configured OpenRouter provider (no network)."""
    model = FakeModel({"kind": "no_info", "answer": "", "sources": []})
    monkeypatch.setattr("app.services.answerers.OpenRouterClient", lambda **_: model)
    return model


def openrouter_settings() -> Settings:
    return settings("openrouter", openrouter_api_key="sk-or-x", assistant_model="m:free")


async def test_openrouter_sends_other_questions_to_the_model(
    db: AsyncSession, user: User, openrouter_model: FakeModel
) -> None:
    await build_answerer(openrouter_settings()).answer(db, user, BUS_QUESTION)

    assert len(openrouter_model.prompts) == 1


async def test_openrouter_keeps_the_fixed_starter_answers(
    db: AsyncSession, user: User, openrouter_model: FakeModel
) -> None:
    # The model only sees checklist text, which doesn't mention Service Canada, so sending a
    # starter question to it turned its fixed answer into "no verified information".
    answer = await build_answerer(openrouter_settings()).answer(db, user, STARTER_QUESTION)

    assert answer.text == canned_answer_for(STARTER_QUESTION).text
    assert openrouter_model.prompts == []


@pytest.mark.parametrize(
    "missing",
    [{"assistant_model": "m:free"}, {"openrouter_api_key": "sk-or-x"}, {}],
    ids=["no-key", "no-model", "neither"],
)
def test_openrouter_without_a_key_and_model_answers_by_keyword(missing: dict) -> None:
    answerer = build_answerer(settings("openrouter", **missing))

    assert not isinstance(answerer, ModelAnswerer)


def test_the_api_key_never_shows_in_the_settings_repr() -> None:
    configured = settings("openrouter", openrouter_api_key="sk-or-secret", assistant_model="m")

    assert "sk-or-secret" not in repr(configured)


def test_canned_provider_keeps_the_fixed_answers() -> None:
    assert isinstance(build_answerer(settings("canned")), CannedAnswerer)


async def test_keyword_provider_answers_from_the_checklist(db: AsyncSession, user: User) -> None:
    answer = await build_answerer(settings("keyword")).answer(db, user, BUS_QUESTION)

    assert answer.sources == [source(await task(db, "bus-pass"))]


async def test_the_ask_endpoint_says_try_again_when_the_model_is_unavailable(
    signed_in: AsyncClient, user: User
) -> None:
    rate_limited = FakeModel(error=ModelUnavailable("rate_limited"))
    app.dependency_overrides[get_answerer] = lambda: ModelAnswerer(rate_limited)

    response = await signed_in.post(
        "/api/v1/assistant/conversation/messages", json={"question": BUS_QUESTION}
    )

    # 503, not 429: the Ask page reads 429 as the daily limit and would hide Retry.
    assert response.status_code == 503
    assert "try again" in response.json()["detail"]
    conversation = await signed_in.get("/api/v1/assistant/conversation")
    assert conversation.json() == {"id": None, "messages": []}
