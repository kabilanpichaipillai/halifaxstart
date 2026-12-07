"""#170: pure rules of the Ask service (no database)."""

import pytest

from app.services.assistant import contains_sin
from app.services.canned_answers import canned_answer_for


@pytest.mark.parametrize(
    "text",
    [
        "123456789",
        "My SIN is 123 456 789.",
        "123-456-789",
        "sin:123456789?",
    ],
)
def test_sin_shaped_numbers_are_found(text: str) -> None:
    assert contains_sin(text)


@pytest.mark.parametrize(
    "text",
    [
        "Call 902-494-2171",  # a phone number: 3-3-4 digits
        "12345678",  # 8 digits
        "1234567890",  # 10 digits
        "I arrive in 10 days",
        "Do I need a bus pass?",
    ],
)
def test_other_numbers_are_not_mistaken_for_a_sin(text: str) -> None:
    assert not contains_sin(text)


def test_a_starter_question_matches_ignoring_case_and_spaces() -> None:
    assert canned_answer_for("  how do i   activate my GIC? ") is canned_answer_for(
        "How do I activate my GIC?"
    )
    assert canned_answer_for("How do I activate my GIC?") is not None


def test_the_bus_pass_starter_is_answered_from_the_students_own_tasks() -> None:
    # #191: Dal includes the U-Pass in fees, other schools don't, so no one fixed text fits.
    assert canned_answer_for("Do I need a bus pass?") is None


def test_any_other_question_has_no_canned_answer() -> None:
    assert canned_answer_for("Where can I buy a winter coat?") is None
