"""#176: every way Google sign-in can fail is one error type carrying the code the web app shows
(?google_error=...), instead of a subclass per code that only changed the code."""

import pytest

from app.services.google_auth import (
    CANCELLED,
    CONFLICT,
    UNAVAILABLE,
    UNVERIFIED,
    GoogleSignInError,
)


def test_without_a_code_it_is_a_plain_failure() -> None:
    assert GoogleSignInError().code == "failed"


@pytest.mark.parametrize(
    ("code", "sent"),
    [
        (UNAVAILABLE, "unavailable"),
        (CANCELLED, "cancelled"),
        (UNVERIFIED, "unverified"),
        (CONFLICT, "conflict"),
    ],
)
def test_each_failure_carries_the_code_the_web_app_shows(code: str, sent: str) -> None:
    assert GoogleSignInError(code).code == sent
