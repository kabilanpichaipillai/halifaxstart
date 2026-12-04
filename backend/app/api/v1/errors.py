from collections.abc import Awaitable
from http import HTTPStatus
from typing import TypeVar

from fastapi import HTTPException, status

from app.services.checklist import OnboardingIncomplete, StatusNotAllowed, TaskNotFound
from app.services.guides import GuideNotFound, StepNotOpen
from app.services.task_page import NoOfficeToVisit

T = TypeVar("T")

# Starlette renamed its 422 constant (HTTP_422_UNPROCESSABLE_ENTITY is deprecated, and the new
# HTTP_422_UNPROCESSABLE_CONTENT is missing from older releases), so use the standard library's.
UNPROCESSABLE = int(HTTPStatus.UNPROCESSABLE_ENTITY)


def unprocessable(error: Exception | str) -> HTTPException:
    """422 with the reason a request was refused, e.g. a domain error's message."""
    return HTTPException(UNPROCESSABLE, str(error))


async def checklist_http_errors(call: Awaitable[T]) -> T:
    """Maps the checklist services' domain errors to the status codes in httpChecklistApi.js."""
    try:
        return await call
    except OnboardingIncomplete as error:
        raise HTTPException(status.HTTP_409_CONFLICT, "Finish onboarding first") from error
    except GuideNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This task has no guide") from error
    except StepNotOpen as error:
        # #23: the answers so far don't lead to that step, or the guide can't finish yet.
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except NoOfficeToVisit as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "This task has no office to visit"
        ) from error
    except TaskNotFound as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found") from error
    except StatusNotAllowed as error:
        raise unprocessable(error) from error
