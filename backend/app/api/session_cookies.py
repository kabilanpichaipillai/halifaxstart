"""The signed-in session's cookies (#5), shared by student and admin sign-in.

Kept apart from the route modules so admin sign-in (api/v1/admin.py) uses the same public helpers
as student sign-in instead of reaching into auth.py's private ones (#176, DPy "Deficient
encapsulation").
"""

from datetime import timedelta
from typing import Any

from fastapi import Response

from app.api.deps import ACCESS_COOKIE, REFRESH_COOKIE
from app.core.clock import utcnow
from app.core.config import get_settings
from app.core.jwt_tokens import create_access_token
from app.schemas.auth import SessionResponse
from app.services.sessions import IssuedSession

ACCESS_COOKIE_PATH = "/api"
REFRESH_COOKIE_PATH = "/api/v1/auth"


def cookie_flags() -> dict[str, Any]:
    """Every cookie we set (#5, #10): HttpOnly, SameSite=Lax, and Secure when served over https."""
    return {"httponly": True, "secure": get_settings().cookie_secure, "samesite": "lax"}


def set_session_cookies(
    response: Response,
    session: IssuedSession,
    organisation_name: str | None = None,
) -> SessionResponse:
    """Access token in the body and a cookie, refresh token in a cookie.

    With "Remember me" both cookies persist (the refresh cookie until the token expires).
    Without it they have no max_age, so they end when the browser closes.
    """
    settings = get_settings()
    access_token = create_access_token(session.user.id)
    if session.remember_me:
        access_max_age = int(timedelta(minutes=settings.access_token_minutes).total_seconds())
        refresh_max_age = max(0, int((session.expires_at - utcnow()).total_seconds()))
    else:
        access_max_age = refresh_max_age = None
    flags = cookie_flags()
    response.set_cookie(
        ACCESS_COOKIE, access_token, max_age=access_max_age, path=ACCESS_COOKIE_PATH, **flags
    )
    refresh = session.refresh_token
    response.set_cookie(
        REFRESH_COOKIE, refresh, max_age=refresh_max_age, path=REFRESH_COOKIE_PATH, **flags
    )
    return SessionResponse(
        id=session.user.id,
        email=session.user.email,
        is_verified=session.user.is_verified,
        is_admin=session.user.is_admin,
        display_name=session.user.display_name,
        organisation_name=organisation_name,
        access_token=access_token,
    )


def clear_session_cookies(response: Response) -> None:
    for name, path in ((ACCESS_COOKIE, ACCESS_COOKIE_PATH), (REFRESH_COOKIE, REFRESH_COOKIE_PATH)):
        response.delete_cookie(name, path=path, **cookie_flags())
