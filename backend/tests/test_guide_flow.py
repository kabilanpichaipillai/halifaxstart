"""#23 guide engine rules (the server's copy of frontend/src/guides/flow.js), on a SIN-shaped
guide: a pausing question, a checklist, a link out and a last question that finishes or loops."""

from typing import Any

import pytest

from app.services.guide_flow import FINISH, PAUSED, can_finish, can_reach, next_step, valid_answers

STEPS: list[dict[str, Any]] = [
    {"id": "about", "type": "info"},
    {
        "id": "study-permit",
        "type": "question",
        "options": [{"value": "yes"}, {"value": "no", "pause": {"title": "Get a permit"}}],
    },
    {"id": "documents", "type": "checklist"},
    {"id": "at-the-office", "type": "info"},
    {"id": "apply", "type": "link_out"},
    {
        "id": "submitted",
        "type": "question",
        "options": [{"value": "yes", "finish": True}, {"value": "no", "goTo": "apply"}],
    },
]

HAS_PERMIT = {"study-permit": "yes"}
NO_PERMIT = {"study-permit": "no"}
SUBMITTED = {"study-permit": "yes", "submitted": "yes"}
NOT_SUBMITTED = {"study-permit": "yes", "submitted": "no"}


@pytest.mark.parametrize(
    ("step", "answers", "expected"),
    [
        ("about", {}, "study-permit"),
        ("study-permit", HAS_PERMIT, "documents"),
        ("documents", HAS_PERMIT, "at-the-office"),
        ("at-the-office", HAS_PERMIT, "apply"),
        ("apply", HAS_PERMIT, "submitted"),
    ],
)
def test_goes_on_to_the_next_step(step: str, answers: dict[str, str], expected: str) -> None:
    assert next_step(STEPS, step, answers) == expected


def test_pauses_when_the_student_has_no_study_permit() -> None:
    assert next_step(STEPS, "study-permit", NO_PERMIT) == PAUSED


def test_finishes_on_yes_to_the_last_question() -> None:
    assert next_step(STEPS, "submitted", SUBMITTED) == FINISH


def test_an_answer_can_send_the_student_back() -> None:
    assert next_step(STEPS, "submitted", NOT_SUBMITTED) == "apply"


@pytest.mark.parametrize(
    ("step", "answers"),
    [("study-permit", {}), ("submitted", HAS_PERMIT), ("not-a-step", {})],
)
def test_no_next_step_for_an_unanswered_question_or_unknown_step(
    step: str, answers: dict[str, str]
) -> None:
    assert next_step(STEPS, step, answers) is None


@pytest.mark.parametrize("step", [s["id"] for s in STEPS])
def test_a_study_permit_reaches_every_step(step: str) -> None:
    assert can_reach(STEPS, step, HAS_PERMIT)


@pytest.mark.parametrize("step", ["documents", "at-the-office", "apply", "submitted"])
def test_no_study_permit_never_gets_past_the_question(step: str) -> None:
    assert can_reach(STEPS, "study-permit", NO_PERMIT)
    assert not can_reach(STEPS, step, NO_PERMIT)


@pytest.mark.parametrize(("step", "answers"), [("documents", {}), ("not-a-step", HAS_PERMIT)])
def test_cannot_reach_a_step_past_an_unanswered_question_or_an_unknown_one(
    step: str, answers: dict[str, str]
) -> None:
    assert not can_reach(STEPS, step, answers)


@pytest.mark.parametrize(
    ("answers", "expected"),
    [
        (SUBMITTED, True),
        (NOT_SUBMITTED, False),
        ({**NO_PERMIT, "submitted": "yes"}, False),
        ({}, False),
    ],
)
def test_can_finish_only_with_a_permit_and_a_submitted_application(
    answers: dict[str, str], expected: bool
) -> None:
    assert can_finish(STEPS, answers) is expected


@pytest.mark.parametrize(
    ("answers", "expected"),
    [
        (SUBMITTED, True),
        ({}, True),
        ({"study-permit": "maybe"}, False),
        ({"about": "yes"}, False),
        # CLAUDE.md §8: nothing outside the guide's own choices, so a SIN can never be stored.
        ({"sin_number": "123456789"}, False),
    ],
)
def test_answers_are_only_the_guides_own_choices(answers: dict[str, str], expected: bool) -> None:
    assert valid_answers(STEPS, answers) is expected
