"""#187: what the weekly summary email says, as plain text and HTML."""

import logging
from datetime import date

import pytest

from app.core.config import get_settings
from app.services.email import OutgoingEmail, send_weekly_summary
from app.services.weekly_summary_rules import Deadline, WeeklySummary
from tests.conftest import Outbox

SUMMARY = WeeklySummary(
    done=6,
    total=15,
    deadlines=(
        Deadline("Open a bank account", date(2026, 9, 17)),
        Deadline("Get a SIN", date(2026, 9, 21)),
    ),
)
TOKEN = "tok-123"


def frontend(path: str) -> str:
    return get_settings().frontend_url.rstrip("/") + path


async def summary_email(summary: WeeklySummary = SUMMARY) -> OutgoingEmail:
    outbox = Outbox()
    await send_weekly_summary(outbox, "student@dal.ca", summary, TOKEN)
    assert len(outbox.messages) == 1
    return outbox.messages[0]


@pytest.mark.parametrize(
    ("done", "subject"),
    [(6, "Your week: 9 tasks left"), (14, "Your week: 1 task left")],
)
async def test_subject_says_how_many_tasks_are_left(done: int, subject: str) -> None:
    email = await summary_email(WeeklySummary(done=done, total=15, deadlines=()))

    assert email.subject == subject
    assert email.to == "student@dal.ca"


async def test_plain_text_has_progress_tasks_left_and_the_next_deadlines() -> None:
    body = (await summary_email()).body

    assert "40% done: 6 of 15 tasks" in body
    assert "9 tasks left" in body
    assert "Thursday, 17 September 2026: Open a bank account" in body
    assert "Monday, 21 September 2026: Get a SIN" in body
    assert f"Open my checklist: {frontend('/checklist')}" in body


async def test_says_so_when_no_deadlines_are_coming_up() -> None:
    email = await summary_email(WeeklySummary(done=1, total=3, deadlines=()))

    assert "No deadlines coming up." in email.body
    assert email.html is not None
    assert "No deadlines coming up." in email.html


async def test_html_has_the_deadlines_and_an_open_checklist_button() -> None:
    html = (await summary_email()).html

    assert html is not None
    assert "40% done" in html
    assert "Open a bank account" in html
    assert "Thursday, 17 September 2026" in html
    assert f'href="{frontend("/checklist")}"' in html
    assert ">Open my checklist<" in html
    assert "<style" not in html
    assert "<img" not in html


async def test_html_escapes_a_personal_task_title() -> None:
    summary = WeeklySummary(1, 2, (Deadline("<b>Rent</b> & keys", date(2026, 9, 17)),))

    html = (await summary_email(summary)).html

    assert html is not None
    assert "&lt;b&gt;Rent&lt;/b&gt; &amp; keys" in html
    assert "<b>Rent</b>" not in html


async def test_footer_turns_off_the_weekly_summary_in_one_click() -> None:
    email = await summary_email()
    query = f"token={TOKEN}&type=weekly_summary"

    assert f"Turn off the weekly summary: {frontend('/unsubscribe?' + query)}" in email.body
    assert f"Manage notifications: {frontend('/settings/notifications')}" in email.body
    assert email.html is not None
    assert ">Turn off the weekly summary<" in email.html
    assert email.unsubscribe_url == frontend("/api/v1/notifications/unsubscribe?" + query)


async def test_a_failed_send_is_logged_without_the_content(
    caplog: pytest.LogCaptureFixture,
) -> None:
    outbox = Outbox()
    outbox.fail = True

    with caplog.at_level(logging.ERROR):
        await send_weekly_summary(outbox, "student@dal.ca", SUMMARY, TOKEN)

    assert "Weekly summary could not be sent: ConnectionError" in caplog.text
    assert "student@dal.ca" not in caplog.text
    assert TOKEN not in caplog.text
