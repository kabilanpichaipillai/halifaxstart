"""#186 (#62): one-click unsubscribe from an email, without logging in (RFC 8058)."""

from datetime import timedelta
from urllib.parse import urlsplit

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import NotificationSettings, User
from app.seed.loader import load_all
from app.services.onboarding import today_in_halifax
from app.services.reminders import send_due_reminders
from tests.conftest import Outbox
from tests.helpers import complete_onboarding

UNSUBSCRIBE = "/api/v1/notifications/unsubscribe"
TOKEN = "a-long-random-unsubscribe-token"
SWITCHES = ("deadline_reminders", "next_step_emails", "weekly_summary")
# What a mail app's Unsubscribe button sends (RFC 8058 section 3.1).
ONE_CLICK = {"List-Unsubscribe": "One-Click"}


@pytest.fixture
async def student(db: AsyncSession) -> int:
    user = User(email="student@dal.ca")
    db.add(user)
    await db.flush()
    db.add(NotificationSettings(user_id=user.id, unsubscribe_token=TOKEN))
    await db.commit()
    return user.id


async def unsubscribe(
    client: AsyncClient, token: str = TOKEN, kind: str = "weekly_summary"
) -> Response:
    return await client.post(UNSUBSCRIBE, params={"token": token, "type": kind}, data=ONE_CLICK)


async def switches(db: AsyncSession, user_id: int) -> dict[str, bool]:
    db.expire_all()
    row = await db.get(NotificationSettings, user_id)
    assert row is not None
    return {name: getattr(row, name) for name in SWITCHES}


ALL_ON = dict.fromkeys(SWITCHES, True)


@pytest.mark.parametrize("kind", SWITCHES)
async def test_one_click_turns_off_that_type_only(
    client: AsyncClient, db: AsyncSession, student: int, kind: str
) -> None:
    response = await unsubscribe(client, kind=kind)

    assert response.status_code == 200
    assert response.json() == {"type": kind}
    assert await switches(db, student) == {**ALL_ON, kind: False}


async def test_the_web_page_can_unsubscribe_without_a_form_body(
    client: AsyncClient, db: AsyncSession, student: int
) -> None:
    response = await client.post(UNSUBSCRIBE, params={"token": TOKEN, "type": "weekly_summary"})

    assert response.status_code == 200
    assert (await switches(db, student))["weekly_summary"] is False


async def test_unsubscribing_twice_is_fine(
    client: AsyncClient, db: AsyncSession, student: int
) -> None:
    await unsubscribe(client)

    assert (await unsubscribe(client)).status_code == 200
    assert (await switches(db, student))["weekly_summary"] is False


async def test_a_wrong_token_changes_nothing_and_names_no_account(
    client: AsyncClient, db: AsyncSession, student: int
) -> None:
    response = await unsubscribe(client, token="not-a-real-token")

    assert response.status_code == 404
    assert response.json() == {"detail": "This unsubscribe link is not valid."}
    assert await switches(db, student) == ALL_ON


@pytest.mark.parametrize(
    "params",
    [
        {"token": TOKEN, "type": "sms"},
        {"token": TOKEN},
        {"type": "weekly_summary"},
        {"token": "x" * 65, "type": "weekly_summary"},
    ],
)
async def test_a_broken_link_is_refused(
    client: AsyncClient, db: AsyncSession, student: int, params: dict[str, str]
) -> None:
    response = await client.post(UNSUBSCRIBE, params=params, data=ONE_CLICK)

    assert response.status_code == 422
    assert await switches(db, student) == ALL_ON


async def test_opening_the_address_does_not_unsubscribe(
    client: AsyncClient, db: AsyncSession, student: int
) -> None:
    # Link scanners and previews fetch links with GET; only a POST unsubscribes (RFC 8058).
    response = await client.get(UNSUBSCRIBE, params={"token": TOKEN, "type": "weekly_summary"})

    assert response.status_code == 405
    assert await switches(db, student) == ALL_ON


# --- acceptance: the unsubscribe link in a reminder works without login ---


async def test_unsubscribing_from_a_reminder_stops_the_next_ones(
    signed_in: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await load_all(db)
    await complete_onboarding(signed_in, "DAL", international=False)
    today = today_in_halifax()
    rent = {"title": "Rent", "due_date": (today + timedelta(days=7)).isoformat()}
    await signed_in.post("/api/v1/checklist/personal-tasks", json=rent)
    await signed_in.post("/api/v1/auth/logout")
    signed_in.cookies.clear()
    outbox.messages.clear()
    assert await send_due_reminders(db, outbox, today) >= 1

    url = urlsplit(outbox.messages[-1].unsubscribe_url or "")
    response = await signed_in.post(f"{url.path}?{url.query}", data=ONE_CLICK)

    assert response.status_code == 200
    outbox.messages.clear()
    assert await send_due_reminders(db, outbox, today + timedelta(days=4)) == 0
