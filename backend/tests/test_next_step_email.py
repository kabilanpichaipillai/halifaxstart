"""#61: what the next-step email says, as text and HTML, and how to turn it off."""

import logging

import pytest

from app.core.config import get_settings
from app.schemas.checklist import TaskRef
from app.services.email import (
    NextStep,
    OutgoingEmail,
    build_message,
    send_next_step_email,
)
from tests.conftest import Outbox

SIN_DONE = NextStep(
    finished="Get SIN",
    unlocked=[TaskRef(id=12, title="Open a bank account"), TaskRef(id=19, title="File taxes")],
)
TOKEN = "tok-123"
UNSUBSCRIBE_QUERY = "token=tok-123&type=next_step_emails"


def frontend(path: str) -> str:
    return get_settings().frontend_url.rstrip("/") + path


async def next_step_email(next_step: NextStep = SIN_DONE) -> OutgoingEmail:
    outbox = Outbox()
    await send_next_step_email(outbox, "student@dal.ca", next_step, TOKEN)
    assert len(outbox.messages) == 1
    return outbox.messages[0]


async def test_goes_to_the_student() -> None:
    assert (await next_step_email()).to == "student@dal.ca"


async def test_subject_names_the_finished_task() -> None:
    assert (await next_step_email()).subject == "You finished Get SIN: here's what's next"


async def test_plain_text_opens_with_the_clients_sentence() -> None:
    body = (await next_step_email()).body

    assert body.startswith("You finished Get SIN. You can now: Open a bank account, File taxes")


async def test_plain_text_links_every_unlocked_task() -> None:
    body = (await next_step_email()).body

    assert f"- Open a bank account: {frontend('/tasks/12')}" in body
    assert f"- File taxes: {frontend('/tasks/19')}" in body


async def test_plain_text_links_the_checklist_and_notification_settings() -> None:
    body = (await next_step_email()).body

    assert f"Open your checklist: {frontend('/checklist')}" in body
    assert f"Manage notifications: {frontend('/settings/notifications')}" in body


async def test_one_unlocked_task_reads_as_a_single_item() -> None:
    one = NextStep(finished="Get SIN", unlocked=[TaskRef(id=12, title="Open a bank account")])

    body = (await next_step_email(one)).body

    assert body.startswith("You finished Get SIN. You can now: Open a bank account\n")


async def test_html_links_every_unlocked_task_and_the_checklist() -> None:
    html = (await next_step_email()).html

    assert html is not None
    assert f'href="{frontend("/tasks/12")}"' in html
    assert ">Open a bank account<" in html
    assert f'href="{frontend("/tasks/19")}"' in html
    assert ">File taxes<" in html
    assert f'href="{frontend("/checklist")}"' in html
    assert ">Open checklist<" in html
    assert f'href="{frontend("/settings/notifications")}"' in html


async def test_html_escapes_task_titles() -> None:
    risky = NextStep(finished="Fish & <chips>", unlocked=[TaskRef(id=3, title="Tea & <cake>")])

    html = (await next_step_email(risky)).html

    assert html is not None
    assert "<chips>" not in html
    assert "<cake>" not in html
    assert "Fish &amp; &lt;chips&gt;" in html
    assert "Tea &amp; &lt;cake&gt;" in html


async def test_footer_turns_off_next_step_emails_only() -> None:
    email = await next_step_email()
    page = frontend(f"/unsubscribe?{UNSUBSCRIBE_QUERY}")

    assert f"Turn off next-step emails: {page}" in email.body
    assert email.html is not None
    assert f'href="{page.replace("&", "&amp;")}"' in email.html


async def test_html_card_is_centred_in_every_mail_app() -> None:
    html = (await next_step_email()).html

    # Outlook ignores CSS margins on tables, so the card needs the align attribute as well.
    assert html is not None
    assert '<table role="presentation" align="center"' in html
    assert "margin:0 auto;" in html


async def test_html_footer_puts_the_links_on_their_own_line() -> None:
    html = (await next_step_email()).html

    assert html is not None
    assert "next-step emails are on.<br>" in html


async def test_mail_apps_get_a_one_click_unsubscribe_for_next_step_emails() -> None:
    email = await next_step_email()

    message = build_message(email, sender="hello@hfxstart.ca")

    one_click = frontend(f"/api/v1/notifications/unsubscribe?{UNSUBSCRIBE_QUERY}")
    assert message["List-Unsubscribe"] == f"<{one_click}>"
    assert message["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"


async def test_a_mail_server_failure_is_logged_not_raised(
    caplog: pytest.LogCaptureFixture,
) -> None:
    class BrokenSender:
        async def send(self, email: OutgoingEmail) -> None:
            raise ConnectionRefusedError

    with caplog.at_level(logging.ERROR):
        await send_next_step_email(BrokenSender(), "student@dal.ca", SIN_DONE, TOKEN)

    assert "Next-step email could not be sent: ConnectionRefusedError" in caplog.text
