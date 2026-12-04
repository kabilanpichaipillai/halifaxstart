from collections.abc import Awaitable
from http import HTTPStatus
from typing import TypeVar

from fastapi import HTTPException, status

from app.services.checklist import OnboardingIncomplete, StatusNotAllowed, TaskNotFound
from app.services.guides import GuideNotFound, InvalidAnswers, StepNotOpen
from app.services.task_page import NoOfficeToVisit

T = TypeVar("T")

# Starlette renamed its 422 constant (HTTP_422_UNPROCESSABLE_ENTITY is deprecated, and the new
# HTTP_422_UNPROCESSABLE_CONTENT is missing from older releases), so use the standard library's.
UNPROCESSABLE = int(HTTPStatus.UNPROCESSABLE_ENTITY)


def unprocessable(error: Exception | str) -> HTTPException:
    """422 with the reason a request was refused, e.g. a domain error's message."""
    return HTTPException(UNPROCESSABLE, str(error))


# The checklist services' domain errors and what the client gets for each (the codes in
# httpChecklistApi.js). A detail of None sends the error's own message, which says what to fix.
# A new error is one more row; none inherits from another to get its answer.
CHECKLIST_ERRORS: tuple[tuple[type[Exception], int, str | None], ...] = (
    (OnboardingIncomplete, status.HTTP_409_CONFLICT, "Finish onboarding first"),
    (GuideNotFound, status.HTTP_404_NOT_FOUND, "This task has no guide"),
    # #23: the answers so far don't lead to that step, or the guide can't finish yet.
    (StepNotOpen, status.HTTP_409_CONFLICT, None),
    (NoOfficeToVisit, status.HTTP_404_NOT_FOUND, "This task has no office to visit"),
    (TaskNotFound, status.HTTP_404_NOT_FOUND, "Task not found"),
    (StatusNotAllowed, UNPROCESSABLE, None),
    (InvalidAnswers, UNPROCESSABLE, None),
)
_CHECKLIST_ERROR_TYPES = tuple(kind for kind, _, _ in CHECKLIST_ERRORS)


def checklist_http_error(error: Exception) -> HTTPException:
    """The HTTP answer for one of the CHECKLIST_ERRORS."""
    code, detail = next(
        (code, detail) for kind, code, detail in CHECKLIST_ERRORS if isinstance(error, kind)
    )
    return HTTPException(code, detail or str(error))


async def checklist_http_errors(call: Awaitable[T]) -> T:
    """Runs a checklist service call and turns its domain errors into HTTP errors."""
    try:
        return await call
    except _CHECKLIST_ERROR_TYPES as error:
        raise checklist_http_error(error) from error
