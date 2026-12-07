"""#52 (task #115): 30 questions a day per student; the 31st gets 429 until Halifax midnight."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.assistant import get_answerer
from app.core.config import Settings
from app.main import app
from app.models import AssistantDailyUsage, Message, User
from app.services.assistant import AssistantUnavailable, ask
from app.services.assistant_usage import (
    DailyLimitReached,
    seconds_until_midnight,
    set_daily_question_limit,
)
from app.services.canned_answers import CannedAnswerer
from app.services.onboarding import today_in_halifax

MESSAGES = "/api/v1/assistant/conversation/messages"
QUESTION = "Do I need a bus pass?"
HALIFAX = ZoneInfo("America/Halifax")
LIMIT = 30


async def ask_api(client: AsyncClient, question: str = QUESTION) -> Response:
    return await client.post(MESSAGES, json={"question": question})


async def student_id(db: AsyncSession) -> int:
    return await db.scalar(select(User.id).where(User.email == "student@dal.ca"))


async def used_today(db: AsyncSession, user_id: int, count: int, day: date | None = None) -> None:
    """Pretend the student already asked `count` questions on `day` (today in Halifax)."""
    usage_date = day or today_in_halifax()
    db.add(AssistantDailyUsage(user_id=user_id, usage_date=usage_date, question_count=count))
    await db.commit()


async def questions_counted(db: AsyncSession, user_id: int) -> int:
    db.expire_all()
    total = select(func.sum(AssistantDailyUsage.question_count))
    return await db.scalar(total.where(AssistantDailyUsage.user_id == user_id)) or 0


def test_the_limit_is_30_a_day_by_default() -> None:
    assert Settings().assistant_daily_limit == LIMIT


# --- an admin-set limit (app_settings) ---


async def set_limit(db: AsyncSession, limit: int) -> None:
    admin = User(email="admin@dal.ca", is_admin=True)
    db.add(admin)
    await db.commit()
    await set_daily_question_limit(db, limit, admin)


async def test_an_admin_set_limit_replaces_30(signed_in: AsyncClient, db: AsyncSession) -> None:
    await set_limit(db, 5)

    statuses = [(await ask_api(signed_in)).status_code for _ in range(6)]

    assert statuses == [201] * 5 + [429]


async def test_raising_the_limit_lets_the_student_ask_again_at_once(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await used_today(db, await student_id(db), LIMIT)
    assert (await ask_api(signed_in)).status_code == 429

    await set_limit(db, LIMIT + 1)

    assert (await ask_api(signed_in)).status_code == 201


# --- the limit ---


async def test_the_30th_question_of_the_day_is_answered(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await used_today(db, await student_id(db), LIMIT - 1)

    assert (await ask_api(signed_in)).status_code == 201


async def test_the_31st_question_gets_429_until_midnight(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await used_today(db, await student_id(db), LIMIT)

    response = await ask_api(signed_in)

    assert response.status_code == 429
    assert response.json() == {"detail": "You've reached today's question limit."}
    retry_after = int(response.headers["Retry-After"])
    assert 0 < retry_after <= 25 * 60 * 60


async def test_a_question_over_the_limit_is_not_saved(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user_id = await student_id(db)
    await used_today(db, user_id, LIMIT)

    await ask_api(signed_in)

    assert await db.scalar(select(func.count()).select_from(Message)) == 0
    assert await questions_counted(db, user_id) == LIMIT


async def test_thirty_questions_in_a_row_then_the_limit(signed_in: AsyncClient) -> None:
    statuses = [(await ask_api(signed_in)).status_code for _ in range(LIMIT + 1)]

    assert statuses == [201] * LIMIT + [429]


async def test_each_answered_question_is_counted_once(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await ask_api(signed_in)
    await ask_api(signed_in)

    assert await questions_counted(db, await student_id(db)) == 2
    assert await db.scalar(select(func.count()).select_from(AssistantDailyUsage)) == 1


# --- what doesn't use up the limit ---


async def test_a_refused_question_is_not_counted(signed_in: AsyncClient, db: AsyncSession) -> None:
    user_id = await student_id(db)

    assert (await ask_api(signed_in, "My SIN is 123 456 789")).status_code == 422
    assert (await ask_api(signed_in, "")).status_code == 422

    assert await questions_counted(db, user_id) == 0


class _NoAnswer:
    async def answer(self, *_: object) -> None:
        raise AssistantUnavailable


async def test_a_question_the_model_could_not_answer_is_not_counted(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    app.dependency_overrides[get_answerer] = _NoAnswer

    assert (await ask_api(signed_in)).status_code == 503
    assert await questions_counted(db, await student_id(db)) == 0


async def test_one_students_questions_dont_count_for_another(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    other = User(email="other@smu.ca")
    db.add(other)
    await db.commit()
    await used_today(db, other.id, LIMIT)

    assert (await ask_api(signed_in)).status_code == 201


async def test_yesterdays_questions_dont_count_today(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await used_today(db, await student_id(db), LIMIT, today_in_halifax() - timedelta(days=1))

    assert (await ask_api(signed_in)).status_code == 201


# --- reset at midnight, Halifax time ---


async def test_the_limit_resets_at_midnight_in_halifax(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    user = await db.get(User, await student_id(db))
    assert user is not None
    day = date(2026, 9, 14)
    await used_today(db, user.id, LIMIT, day)
    answerer = CannedAnswerer()
    before_midnight = datetime.combine(day, time(23, 59, 59), tzinfo=HALIFAX)
    midnight = datetime.combine(day + timedelta(days=1), time(0), tzinfo=HALIFAX)

    with pytest.raises(DailyLimitReached):
        await ask(db, user, QUESTION, answerer, now=before_midnight)
    answer = await ask(db, user, QUESTION, answerer, now=midnight)

    assert answer.question.text == QUESTION


async def test_the_day_is_halifax_time_not_utc(signed_in: AsyncClient, db: AsyncSession) -> None:
    # 22:00 in Halifax on the 14th is already the 15th in UTC; it still counts for the 14th.
    user = await db.get(User, await student_id(db))
    assert user is not None
    await used_today(db, user.id, LIMIT, date(2026, 9, 14))

    with pytest.raises(DailyLimitReached):
        late = datetime(2026, 9, 14, 22, 0, tzinfo=HALIFAX)
        await ask(db, user, QUESTION, CannedAnswerer(), now=late)


@pytest.mark.parametrize(
    ("now", "seconds"),
    [
        (datetime(2026, 9, 14, 23, 59, 30, tzinfo=HALIFAX), 30),
        (datetime(2026, 9, 14, 0, 0, tzinfo=HALIFAX), 24 * 60 * 60),
        (datetime(2026, 9, 14, 12, 0, tzinfo=HALIFAX), 12 * 60 * 60),
        # The clocks go back at 02:00 on 1 Nov 2026, so that day is 25 hours long.
        (datetime(2026, 11, 1, 0, 0, tzinfo=HALIFAX), 25 * 60 * 60),
    ],
)
def test_seconds_until_midnight_in_halifax(now: datetime, seconds: int) -> None:
    assert seconds_until_midnight(now) == seconds


def test_seconds_until_midnight_from_a_utc_time() -> None:
    # 03:00 UTC on the 15th is 00:00 ADT on the 15th: a whole day to go.
    now = datetime(2026, 9, 15, 3, 0, tzinfo=ZoneInfo("UTC"))

    assert seconds_until_midnight(now) == 24 * 60 * 60
