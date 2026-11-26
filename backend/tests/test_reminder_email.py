"""#60: what a deadline reminder email says, as plain text and HTML."""

import logging
from datetime import date

import pytest

from app.core.config import get_settings
from app.services.email import (
    DeadlineReminder,
    OutgoingEmail,
    build_message,
    send_deadline_reminder,
)
from tests.conftest import Outbox

BANK = DeadlineReminder(
    title="Open a bank account",
    description="Pick a bank and book an appointment.",
    due=date(2026, 9, 17),
    days_left=7,
    path="/tasks/12",
)


def frontend(path: str) -> str:
    return get_settings().frontend_url.rstrip("/") + path


async def reminder_email(reminder: DeadlineReminder = BANK) -> OutgoingEmail:
    outbox = Outbox()
    await send_deadline_reminder(outbox, "student@dal.ca", reminder)
    assert len(outbox.messages) == 1
    return outbox.messages[0]


@pytest.mark.parametrize(
    ("days_left", "subject"),
    [
        (7, "Open a bank account is due in 7 days"),
        (3, "Open a bank account is due in 3 days"),
        (1, "Open a bank account is due in 1 day"),
    ],
)
async def test_subject(days_left: int, subject: str) -> None:
    reminder = DeadlineReminder(BANK.title, BANK.description, BANK.due, days_left, BANK.path)

    assert (await reminder_email(reminder)).subject == subject


async def test_goes_to_the_student() -> None:
    assert (await reminder_email()).to == "student@dal.ca"


async def test_plain_text_has_title_due_date_description_and_both_links() -> None:
    body = (await reminder_email()).body

    assert "Open a bank account" in body
    assert "Thursday, 17 September 2026" in body
    assert "Pick a bank and book an appointment." in body
    assert f"Open task: {frontend('/tasks/12')}" in body
    assert f"Manage notifications: {frontend('/settings/notifications')}" in body


async def test_html_has_an_open_task_button_and_a_manage_notifications_link() -> None:
    html = (await reminder_email()).html

    assert html is not None
    assert "Thursday, 17 September 2026" in html
    assert "Pick a bank and book an appointment." in html
    assert f'href="{frontend("/tasks/12")}"' in html
    assert ">Open task<" in html
    assert f'href="{frontend("/settings/notifications")}"' in html
    assert ">Manage notifications<" in html


async def test_html_is_built_for_email_clients() -> None:
    # Gmail drops <style> blocks in some views and Outlook ignores most CSS layout: tables and
    # inline styles only, and no images that could be blocked.
    html = (await reminder_email()).html

    assert html is not None
    assert "<table" in html
    assert "<style" not in html
    assert "<img" not in html
    assert 'name="viewport"' in html


async def test_html_escapes_a_title_with_markup() -> None:
    reminder = DeadlineReminder("<b>Boots</b> & mitts", "", BANK.due, 3, "/tasks/personal/4")

    html = (await reminder_email(reminder)).html

    assert html is not None
    assert "&lt;b&gt;Boots&lt;/b&gt; &amp; mitts" in html
    assert "<b>Boots</b>" not in html


async def test_a_failed_send_is_logged_without_the_content(
    caplog: pytest.LogCaptureFixture,
) -> None:
    outbox = Outbox()
    outbox.fail = True

    with caplog.at_level(logging.ERROR):
        await send_deadline_reminder(outbox, "student@dal.ca", BANK)

    assert "Deadline reminder could not be sent: ConnectionError" in caplog.text
    assert "student@dal.ca" not in caplog.text
    assert "bank" not in caplog.text.lower()


def test_message_with_html_is_sent_as_plain_text_plus_html() -> None:
    message = build_message(
        OutgoingEmail(to="a@dal.ca", subject="Hi", body="Plain", html="<p>Rich</p>"),
        sender="HfxStart <no-reply@hfxstart.ca>",
    )

    assert message.get_content_type() == "multipart/alternative"
    parts = [part.get_content_type() for part in message.iter_parts()]
    assert parts == ["text/plain", "text/html"]


def test_message_without_html_stays_plain_text() -> None:
    message = build_message(
        OutgoingEmail(to="a@dal.ca", subject="Hi", body="Plain"),
        sender="HfxStart <no-reply@hfxstart.ca>",
    )

    assert message.get_content_type() == "text/plain"
    assert message["To"] == "a@dal.ca"
    assert message["Subject"] == "Hi"
