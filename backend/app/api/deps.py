from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.jwt_tokens import ACCESS_TOKEN_TYPE, decode_token
from app.models import User

ACCESS_COOKIE = "access_token"
REFRESH_COOKIE = "refresh_token"

_bearer = HTTPBearer(auto_error=False)


async def get_optional_user(
    db: Annotated[AsyncSession, Depends(get_db)],
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    access_cookie: Annotated[str | None, Cookie(alias=ACCESS_COOKIE)] = None,
) -> User | None:
    """The signed-in user, from an `Authorization: Bearer` header or the access-token cookie, or
    None for a missing, invalid or expired token. For pages that also work signed out (#63)."""
    token = credentials.credentials if credentials else access_cookie
    user_id = decode_token(token, ACCESS_TOKEN_TYPE) if token else None
    return await db.get(User, user_id) if user_id else None


OptionalUser = Annotated[User | None, Depends(get_optional_user)]


async def get_current_user(user: OptionalUser) -> User:
    """The signed-in user, or 401."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def require_admin(user: CurrentUser) -> User:
    """Only admins get through (REQ-AUTH-006)."""
    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not allowed",
        )
    return user


AdminUser = Annotated[User, Depends(require_admin)]


async def get_verified_user(user: CurrentUser) -> User:
    """The signed-in user, once they have opened the activation link in their email.

    Unverified students may only sign in, check `/auth/me`, resend the link and log out; every
    other screen of the app waits until the email is confirmed.
    """
    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Verify your email to continue"
        )
    return user


VerifiedUser = Annotated[User, Depends(get_verified_user)]
