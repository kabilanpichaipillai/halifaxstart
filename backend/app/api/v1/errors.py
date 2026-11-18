from collections.abc import Awaitable
from typing import TypeVar

from fastapi import HTTPException, status

from app.services.checklist import OnboardingIncomplete, StatusNotAllowed, TaskNotFound
from app.services.guides import GuideNotFound, StepNotOpen
from app.services.task_page import NoOfficeToVisit

T = TypeVar("T")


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
        # A plain 422: Starlette renamed the constant between versions.
        raise HTTPException(422, str(error)) from error
