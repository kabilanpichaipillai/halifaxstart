import logging

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.services.email import (
    DisabledEmailSender,
    OutgoingEmail,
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
