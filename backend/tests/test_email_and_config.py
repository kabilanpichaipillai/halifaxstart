import logging

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.services.email import (
    DisabledEmailSender,
    OutgoingEmail,
    SmtpEmailSender,
    send_verification_email,
    verification_link,
)


def test_verification_link_points_at_the_web_app() -> None:
    assert verification_link("abc-123_x") == "http://localhost:5173/verify-email?token=abc-123_x"


async def test_disabled_sender_logs_the_skip_but_not_the_link(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.DEBUG):
        await send_verification_email(DisabledEmailSender(), "student@dal.ca", "secret-token")

    assert "skipped email" in caplog.text
    assert "secret-token" not in caplog.text


async def test_send_failure_is_logged_without_details(caplog: pytest.LogCaptureFixture) -> None:
    class BrokenSender:
        async def send(self, email: OutgoingEmail) -> None:
            raise OSError(f"could not deliver {email.body}")

    with caplog.at_level(logging.DEBUG):
        await send_verification_email(BrokenSender(), "student@dal.ca", "secret-token")

    assert "Verification email could not be sent: OSError" in caplog.text
    assert "secret-token" not in caplog.text


def test_secret_key_is_required_outside_local_development() -> None:
    with pytest.raises(ValidationError, match="SECRET_KEY must be set"):
        Settings(environment="production")

    assert Settings(environment="production", secret_key="x" * 48).secret_key == "x" * 48


class FakeSmtp:
    """Records what SmtpEmailSender asks of smtplib.SMTP, without a network."""

    calls: list = []

    def __init__(self, host: str, port: int, timeout: float) -> None:
        FakeSmtp.calls = [("connect", host, port, timeout)]

    def __enter__(self) -> "FakeSmtp":
        return self

    def __exit__(self, *exc: object) -> None:
        FakeSmtp.calls.append(("quit",))

    def starttls(self) -> None:
        FakeSmtp.calls.append(("starttls",))

    def login(self, user: str, password: str) -> None:
        FakeSmtp.calls.append(("login", user))

    def send_message(self, message) -> None:
        FakeSmtp.calls.append(("send", message["To"], message["Subject"]))


EMAIL = OutgoingEmail(to="student@dal.ca", subject="Hello", body="Hi")


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        (
            {"smtp_starttls": True, "smtp_username": "app", "smtp_password": "pw"},
            ["connect", "starttls", "login", "send", "quit"],
        ),
        ({"smtp_starttls": False}, ["connect", "send", "quit"]),
    ],
)
async def test_smtp_sender_connects_secures_logs_in_and_sends(
    monkeypatch: pytest.MonkeyPatch, changes: dict, expected: list[str]
) -> None:
    monkeypatch.setattr("app.services.email.smtplib.SMTP", FakeSmtp)
    settings = Settings(smtp_host="mail.example.org", smtp_port=2525, **changes)

    await SmtpEmailSender(settings).send(EMAIL)

    assert [call[0] for call in FakeSmtp.calls] == expected
    assert FakeSmtp.calls[0] == ("connect", "mail.example.org", 2525, 15)
    assert ("send", "student@dal.ca", "Hello") in FakeSmtp.calls
