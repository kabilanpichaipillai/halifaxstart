"""#185 (#62): the Notifications page's three switches, saved one at a time."""

from datetime import timedelta
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import NotificationSettings
from app.seed.loader import load_all
from app.services.onboarding import today_in_halifax
from app.services.reminders import send_due_reminders
from tests.conftest import Outbox
from tests.helpers import complete_onboarding, log_in, sign_up, token_from, verify

SETTINGS = "/api/v1/notifications/settings"
ALL_ON = {"deadline_reminders": True, "next_step_emails": True, "weekly_summary": True}
ALL_OFF = {"deadline_reminders": False, "next_step_emails": False, "weekly_summary": False}


async def switch(client: AsyncClient, **body: Any) -> Response:
    return await client.patch(SETTINGS, json=body)


async def saved(client: AsyncClient) -> dict[str, bool]:
    response = await client.get(SETTINGS)
    assert response.status_code == 200, response.text
    return response.json()


async def rows(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(NotificationSettings))


# --- access ---


@pytest.mark.parametrize("method", ["GET", "PATCH"])
async def test_settings_need_sign_in(client: AsyncClient, method: str) -> None:
    response = await client.request(method, SETTINGS, json={"weekly_summary": False})

    assert response.status_code == 401


@pytest.mark.parametrize("method", ["GET", "PATCH"])
async def test_settings_need_a_verified_email(client: AsyncClient, method: str) -> None:
    await sign_up(client)
    await log_in(client)

    response = await client.request(method, SETTINGS, json={"weekly_summary": False})

    assert response.status_code == 403


# --- reading ---


async def test_every_switch_is_on_before_the_student_changes_one(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    assert await saved(signed_in) == ALL_ON
    # Reading doesn't create a row: no row already means every switch is on.
    assert await rows(db) == 0


# --- saving one switch at a time ---


@pytest.mark.parametrize("name", sorted(ALL_ON))
async def test_turning_one_switch_off_leaves_the_others_on(
    signed_in: AsyncClient, name: str
) -> None:
    response = await switch(signed_in, **{name: False})

    assert response.status_code == 200
    assert response.json() == {**ALL_ON, name: False}
    assert await saved(signed_in) == {**ALL_ON, name: False}


async def test_turning_all_three_off(signed_in: AsyncClient) -> None:
    for name in ALL_ON:
        await switch(signed_in, **{name: False})

    assert await saved(signed_in) == ALL_OFF


async def test_turning_a_switch_back_on(signed_in: AsyncClient) -> None:
    await switch(signed_in, weekly_summary=False)

    response = await switch(signed_in, weekly_summary=True)

    assert response.json() == ALL_ON


async def test_saving_several_switches_at_once(signed_in: AsyncClient) -> None:
    response = await switch(signed_in, deadline_reminders=False, weekly_summary=False)

    assert response.json() == {**ALL_OFF, "next_step_emails": True}


async def test_saving_keeps_one_row_and_its_unsubscribe_token(
    signed_in: AsyncClient, db: AsyncSession
) -> None:
    await switch(signed_in, weekly_summary=False)
    token = await db.scalar(select(NotificationSettings.unsubscribe_token))

    await switch(signed_in, deadline_reminders=False)

    assert await rows(db) == 1
    db.expire_all()
    assert await db.scalar(select(NotificationSettings.unsubscribe_token)) == token


async def test_an_empty_change_saves_nothing(signed_in: AsyncClient, db: AsyncSession) -> None:
    response = await switch(signed_in)

    assert response.status_code == 200
    assert response.json() == ALL_ON
    assert await rows(db) == 0


@pytest.mark.parametrize(
    "body",
    [
        {"weekly_summary": None},
        {"weekly_summary": "false"},
        {"weekly_summary": 0},
        {"unsubscribe_token": "mine-now"},
        {"sms": True},
    ],
)
async def test_only_true_or_false_for_the_three_switches(
    signed_in: AsyncClient, body: dict[str, Any]
) -> None:
    response = await signed_in.patch(SETTINGS, json=body)

    assert response.status_code == 422
    assert await saved(signed_in) == ALL_ON


async def test_one_students_switches_dont_change_anothers(
    client: AsyncClient, signed_in: AsyncClient, outbox: Outbox
) -> None:
    await switch(signed_in, deadline_reminders=False)
    await signed_in.post("/api/v1/auth/logout")

    await sign_up(client, email="second@smu.ca")
    await verify(client, token_from(outbox.messages[-1]))
    await log_in(client, email="second@smu.ca")

    assert await saved(client) == ALL_ON


# --- acceptance: turning off deadline reminders stops those emails only ---


async def test_turning_off_deadline_reminders_stops_them(
    signed_in: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await load_all(db)
    await complete_onboarding(signed_in, "DAL", international=False)
    today = today_in_halifax()
    due = (today + timedelta(days=7)).isoformat()
    await signed_in.post(
        "/api/v1/checklist/personal-tasks", json={"title": "Rent", "due_date": due}
    )
    await switch(signed_in, deadline_reminders=False)
    outbox.messages.clear()

    assert await send_due_reminders(db, outbox, today) == 0
    assert outbox.messages == []
