"""#176: sign-up and Forgot password read an email the same way, and sign-up and Reset password
check a new password the same way, so each rule is one type instead of a validator per form."""

import pytest
from pydantic import TypeAdapter, ValidationError

from app.schemas.auth import NewPassword, NormalisedEmail

email = TypeAdapter(NormalisedEmail)
password = TypeAdapter(NewPassword)


def test_an_email_is_trimmed_and_lowercased() -> None:
    assert email.validate_python("  Student@Dal.CA ") == "student@dal.ca"


@pytest.mark.parametrize("typed", ["not-an-email", "   ", "student@"])
def test_anything_but_an_email_is_refused(typed: str) -> None:
    with pytest.raises(ValidationError):
        email.validate_python(typed)


@pytest.mark.parametrize(
    ("typed", "message"),
    [
        ("short1", "at least 8 characters"),
        ("a1" * 65, "at most 128 characters"),
        ("lettersonly", "one letter and one number"),
    ],
)
def test_a_new_password_follows_the_sign_up_rules(typed: str, message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        password.validate_python(typed)


def test_a_good_new_password_is_kept_as_typed() -> None:
    assert password.validate_python(" pass word 1 ") == " pass word 1 "
