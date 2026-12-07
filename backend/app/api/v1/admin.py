"""Admin sign-in (REQ-AUTH-006): the student login checks, for admins only."""

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.api.session_cookies import set_session_cookies
from app.api.v1.auth import INVALID_CREDENTIALS, TOO_MANY_ATTEMPTS, DbSession
from app.schemas.auth import LoginRequest, SessionResponse
from app.services import sessions as session_service

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post(
    "/login",
    response_model=SessionResponse,
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": INVALID_CREDENTIALS},
        status.HTTP_429_TOO_MANY_REQUESTS: {
            "description": f"{TOO_MANY_ATTEMPTS}; see the Retry-After header"
        },
    },
)
async def admin_login(
    body: LoginRequest, request: Request, response: Response, db: DbSession
) -> SessionResponse:
    """Log in with email and password. Only admins get a session."""
    ip = request.client.host if request.client else None
    try:
        user = await session_service.authenticate(db, body.email, body.password, ip)
    except session_service.TooManyAttemptsError as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail=TOO_MANY_ATTEMPTS,
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from None
    except session_service.InvalidCredentialsError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS) from None

    if not user.is_admin:
        # Same answer as a wrong password, so an outsider learns nothing.
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)

    session = await session_service.start_session(db, user, body.remember_me)
    return set_session_cookies(response, session)
