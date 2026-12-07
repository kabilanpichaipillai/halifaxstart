"""#23 guide engine rules (the server's copy of frontend/src/guides/flow.js), on a SIN-shaped
guide: a pausing question, a method question, a checklist, a link out and a last screen that
finishes the guide (#24)."""

from typing import Any

import pytest

from app.services.guide_flow import (
    FINISH,
    PAUSED,
    can_finish,
    can_reach,
    fits,
    next_step,
    status_after,
    valid_answers,
)

STEPS: list[dict[str, Any]] = [
    {"id": "about", "type": "info"},
    {
        "id": "study-permit",
        "type": "question",
        "options": [{"value": "yes"}, {"value": "no", "pause": {"title": "Get a permit"}}],
    },
    {
        "id": "method",
        "type": "question",
        "options": [{"value": "online"}, {"value": "in_person"}],
    },
    {"id": "documents", "type": "checklist"},
    {"id": "apply", "type": "link_out"},
    {"id": "confirm", "type": "info", "finish": True},
]

HAS_PERMIT = {"study-permit": "yes"}
NO_PERMIT = {"study-permit": "no"}
ONLINE = {"study-permit": "yes", "method": "online"}
IN_PERSON = {"study-permit": "yes", "method": "in_person"}


@pytest.mark.parametrize(
    ("step", "answers", "expected"),
    [
        ("about", {}, "study-permit"),
        ("study-permit", HAS_PERMIT, "method"),
        ("method", ONLINE, "documents"),
        ("method", IN_PERSON, "documents"),
        ("documents", ONLINE, "apply"),
        ("apply", ONLINE, "confirm"),
    ],
)
def test_goes_on_to_the_next_step(step: str, answers: dict[str, str], expected: str) -> None:
    assert next_step(STEPS, step, answers) == expected


def test_pauses_when_the_student_has_no_study_permit() -> None:
    assert next_step(STEPS, "study-permit", NO_PERMIT) == PAUSED


@pytest.mark.parametrize("answers", [ONLINE, IN_PERSON])
def test_the_confirmation_screen_finishes_the_guide(answers: dict[str, str]) -> None:
    assert next_step(STEPS, "confirm", answers) == FINISH


@pytest.mark.parametrize(
    ("step", "answers"),
    [("study-permit", {}), ("method", HAS_PERMIT), ("not-a-step", {})],
)
def test_no_next_step_for_an_unanswered_question_or_unknown_step(
    step: str, answers: dict[str, str]
) -> None:
    assert next_step(STEPS, step, answers) is None


@pytest.mark.parametrize("step", [s["id"] for s in STEPS])
def test_a_permit_and_a_method_reach_every_step(step: str) -> None:
    assert can_reach(STEPS, step, ONLINE)


@pytest.mark.parametrize("step", ["method", "documents", "apply", "confirm"])
def test_no_study_permit_never_gets_past_the_question(step: str) -> None:
    assert can_reach(STEPS, "study-permit", NO_PERMIT)
    assert not can_reach(STEPS, step, {**NO_PERMIT, "method": "online"})


def test_the_documents_wait_for_the_method() -> None:
    assert can_reach(STEPS, "method", HAS_PERMIT)
    assert not can_reach(STEPS, "documents", HAS_PERMIT)


@pytest.mark.parametrize(("step", "answers"), [("method", {}), ("not-a-step", ONLINE)])
def test_cannot_reach_a_step_past_an_unanswered_question_or_an_unknown_one(
    step: str, answers: dict[str, str]
) -> None:
    assert not can_reach(STEPS, step, answers)


@pytest.mark.parametrize(
    ("answers", "expected"),
    [
        (ONLINE, True),
        (IN_PERSON, True),
        (HAS_PERMIT, False),
        ({**NO_PERMIT, "method": "online"}, False),
        ({}, False),
    ],
)
def test_can_finish_only_with_a_permit_and_a_method(
    answers: dict[str, str], expected: bool
) -> None:
    assert can_finish(STEPS, answers) is expected


@pytest.mark.parametrize(
    ("answers", "expected"),
    [
        (ONLINE, True),
        ({}, True),
        ({"study-permit": "maybe"}, False),
        ({"method": "by_mail"}, False),
        ({"about": "yes"}, False),
        # CLAUDE.md §8: nothing outside the guide's own choices, so a SIN can never be stored.
        ({"sin_number": "123456789"}, False),
    ],
)
def test_answers_are_only_the_guides_own_choices(answers: dict[str, str], expected: bool) -> None:
    assert valid_answers(STEPS, answers) is expected


# #23a AC2: an answer can send the student to a different step (`goTo`), skipping the ones between.
BRANCHING: list[dict[str, Any]] = [
    {
        "id": "kind",
        "type": "question",
        "options": [{"value": "new", "goTo": "apply"}, {"value": "renew"}],
    },
    {"id": "old-card", "type": "question", "options": [{"value": "yes"}, {"value": "no"}]},
    {"id": "apply", "type": "info", "finish": True},
]
NEW = {"kind": "new"}
RENEW = {"kind": "renew"}


def test_an_answer_can_jump_to_a_later_step() -> None:
    assert next_step(BRANCHING, "kind", NEW) == "apply"


def test_the_step_an_answer_jumps_to_is_reachable_without_the_skipped_question() -> None:
    assert can_reach(BRANCHING, "apply", NEW)


def test_a_step_the_answers_jump_over_is_not_reachable() -> None:
    assert not can_reach(BRANCHING, "old-card", NEW)


@pytest.mark.parametrize(
    ("answers", "expected"),
    [(RENEW, False), ({**RENEW, "old-card": "yes"}, True)],
    ids=["renew, old card unanswered", "renew, old card answered"],
)
def test_the_other_answer_still_goes_through_every_step(
    answers: dict[str, str], expected: bool
) -> None:
    assert can_reach(BRANCHING, "old-card", answers)
    assert can_reach(BRANCHING, "apply", answers) is expected


@pytest.mark.parametrize(
    ("answers", "expected"),
    [(NEW, True), (RENEW, False), ({**RENEW, "old-card": "no"}, True), ({}, False)],
)
def test_can_finish_along_either_branch(answers: dict[str, str], expected: bool) -> None:
    assert can_finish(BRANCHING, answers) is expected


def test_an_answer_that_loops_back_never_hangs() -> None:
    looping = [
        {"id": "a", "type": "question", "options": [{"value": "again", "goTo": "a"}]},
        {"id": "b", "type": "info", "finish": True},
    ]

    assert not can_reach(looping, "b", {"a": "again"})
    assert not can_finish(looping, {"a": "again"})


# #176: whether saved progress still fits the guide, and the status a move leaves it in.
@pytest.mark.parametrize(
    ("step", "answers", "expected"),
    [
        ("documents", ONLINE, True),
        ("method", HAS_PERMIT, True),
        ("documents", HAS_PERMIT, False),  # the method question is still unanswered
        ("method", {"study-permit": "maybe"}, False),  # not one of the guide's options
        ("removed-step", ONLINE, False),
    ],
)
def test_progress_fits_only_with_valid_answers_that_reach_the_step(
    step: str, answers: dict[str, str], expected: bool
) -> None:
    assert fits(STEPS, step, answers) is expected


@pytest.mark.parametrize(
    ("step", "answers", "expected"),
    [("study-permit", NO_PERMIT, "paused"), ("study-permit", HAS_PERMIT, "in_progress")],
)
def test_a_move_pauses_the_guide_only_when_the_answer_stops_it(
    step: str, answers: dict[str, str], expected: str
) -> None:
    assert status_after(STEPS, step, answers) == expected
