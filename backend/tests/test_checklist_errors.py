"""#202: the table that turns checklist domain errors into HTTP answers (api/v1/errors.py)."""

import pytest

from app.api.v1.errors import checklist_http_error
from app.services.checklist import OnboardingIncomplete, StatusNotAllowed, TaskNotFound
from app.services.guides import GuideNotFound, InvalidAnswers, StepNotOpen
from app.services.task_page import NoOfficeToVisit


@pytest.mark.parametrize(
    ("error", "status", "detail"),
    [
        (OnboardingIncomplete(), 409, "Finish onboarding first"),
        (TaskNotFound(), 404, "Task not found"),
        (GuideNotFound(), 404, "This task has no guide"),
        (NoOfficeToVisit(), 404, "This task has no office to visit"),
        (
            StepNotOpen("Answer the earlier questions first"),
            409,
            "Answer the earlier questions first",
        ),
        (
            StatusNotAllowed("Only application tasks can be Applied"),
            422,
            "Only application tasks can be Applied",
        ),
        (InvalidAnswers("Invalid answer"), 422, "Invalid answer"),
    ],
)
def test_each_domain_error_gets_its_status_and_message(
    error: Exception, status: int, detail: str
) -> None:
    http = checklist_http_error(error)

    assert (http.status_code, http.detail) == (status, detail)


@pytest.mark.parametrize(
    ("error", "not_a"),
    [
        (GuideNotFound, TaskNotFound),
        (NoOfficeToVisit, TaskNotFound),
        (InvalidAnswers, StatusNotAllowed),
    ],
)
def test_a_specific_error_is_not_dressed_up_as_another(
    error: type[Exception], not_a: type[Exception]
) -> None:
    # "This task has no guide" is not "task not found": each has its own row in the table, so
    # none needs to inherit from another to get the right answer.
    assert not issubclass(error, not_a)
