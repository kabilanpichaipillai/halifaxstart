from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ACCESS_COOKIE, REFRESH_COOKIE, get_current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import create_access_token, create_refresh_token
from app.models import User
from app.schemas.auth import (
    AuthUser,
    MessageResponse,
    SignupRequest,
    SignupResponse,
    VerifyEmailRequest,
)
from app.services import auth as auth_service
from app.services.email import EmailSender, get_email_sender, send_verification_email

router = APIRouter(prefix="/auth", tags=["auth"])

EMAIL_UNAVAILABLE = "That email can't be used"
INVALID_LINK = "This link is invalid or expired"

DbSession = Annotated[AsyncSession, Depends(get_db)]
Sender = Annotated[EmailSender, Depends(get_email_sender)]


def _set_session_cookies(response: Response, user: User) -> str:
    """Sign the user in: access token in the body and a cookie, refresh token in a cookie."""
    settings = get_settings()
    access_token = create_access_token(user.id)
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=settings.access_token_minutes * 60,
        path="/api",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    # No max_age: sign-up has no "Remember me", so the session ends with the browser (#5 owns
    # the 30-day variant on log in).
    response.set_cookie(
        REFRESH_COOKIE,
        create_refresh_token(user.id),
        path="/api/v1/auth",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    return access_token


@router.post(
    "/signup",
    response_model=SignupResponse,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"description": EMAIL_UNAVAILABLE}},
)
async def signup(
    body: SignupRequest,
    response: Response,
    background_tasks: BackgroundTasks,
    db: DbSession,
    sender: Sender,
) -> SignupResponse:
    """Create an unverified account, sign the student in and email a verification link."""
    try:
        user, token = await auth_service.register_user(db, body.email, body.password)
    except auth_service.EmailUnavailableError:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=EMAIL_UNAVAILABLE) from None

    background_tasks.add_task(send_verification_email, sender, user.email, token)
    access_token = _set_session_cookies(response, user)
    return SignupResponse(
        id=user.id, email=user.email, is_verified=user.is_verified, access_token=access_token
    )


@router.post(
    "/resend-verification",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        401: {"description": "Not signed in"},
        409: {"description": "Email already verified"},
        429: {"description": "Cooldown active; see the Retry-After header"},
    },
)
async def resend_verification(
    background_tasks: BackgroundTasks,
    db: DbSession,
    sender: Sender,
    user: Annotated[User, Depends(get_current_user)],
) -> MessageResponse:
    """Email a new verification link; earlier links stop working. Once per 60 seconds."""
    try:
        token = await auth_service.resend_verification(db, user)
    except auth_service.AlreadyVerifiedError:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Email is already verified") from None
    except auth_service.ResendCooldownError as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Please wait before requesting another email",
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from None

    background_tasks.add_task(send_verification_email, sender, user.email, token)
    return MessageResponse(message="Verification email sent")


@router.post(
    "/verify-email",
    response_model=AuthUser,
    responses={400: {"description": INVALID_LINK}},
)
async def verify_email(body: VerifyEmailRequest, db: DbSession) -> AuthUser:
    """Mark the account verified. Works signed out, so the link can be opened on any device."""
    try:
        user = await auth_service.verify_email(db, body.token)
    except auth_service.InvalidVerificationTokenError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=INVALID_LINK) from None
    return AuthUser.model_validate(user)
