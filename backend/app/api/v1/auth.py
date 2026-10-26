import secrets
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Cookie,
    Depends,
    HTTPException,
    Query,
    Request,
    Response,
    status,
)
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ACCESS_COOKIE, REFRESH_COOKIE, VerifiedUser, get_current_user
from app.core.clock import utcnow
from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import create_access_token
from app.models import User
from app.schemas.auth import (
    AuthUser,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    ProfileUpdate,
    ResetPasswordRequest,
    ResetTokenRequest,
    SessionResponse,
    SignupRequest,
    VerifyEmailRequest,
)
from app.services import auth as auth_service
from app.services import google_auth as google_service
from app.services import password_reset as reset_service
from app.services import profile as profile_service
from app.services import sessions as session_service
from app.services.email import (
    EmailSender,
    get_email_sender,
    send_password_reset_email,
    send_verification_email,
)

router = APIRouter(prefix="/auth", tags=["auth"])

EMAIL_UNAVAILABLE = "That email can't be used"
INVALID_LINK = "This link is invalid or expired"
INVALID_CREDENTIALS = "Invalid email or password"
TOO_MANY_ATTEMPTS = "Too many attempts, try again later"
SESSION_EXPIRED = "Session expired, please log in again"

ACCESS_COOKIE_PATH = "/api"
REFRESH_COOKIE_PATH = "/api/v1/auth"
# Holds state, nonce and PKCE verifier between /google/start and /google/callback (#10).
GOOGLE_FLOW_COOKIE = "google_oauth"
GOOGLE_FLOW_COOKIE_PATH = "/api/v1/auth/google"

DbSession = Annotated[AsyncSession, Depends(get_db)]
Sender = Annotated[EmailSender, Depends(get_email_sender)]
RefreshCookie = Annotated[str | None, Cookie(alias=REFRESH_COOKIE)]


def _set_session_cookies(
    response: Response, session: session_service.IssuedSession
) -> SessionResponse:
    """Access token in the body and a cookie, refresh token in a cookie.

    With "Remember me" both cookies persist (the refresh cookie until the token expires).
    Without it they have no max_age, so they end when the browser closes.
    """
    settings = get_settings()
    access_token = create_access_token(session.user.id)
    if session.remember_me:
        access_max_age = settings.access_token_minutes * 60
        refresh_max_age = max(0, int((session.expires_at - utcnow()).total_seconds()))
    else:
        access_max_age = refresh_max_age = None
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=access_max_age,
        path=ACCESS_COOKIE_PATH,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    response.set_cookie(
        REFRESH_COOKIE,
        session.refresh_token,
        max_age=refresh_max_age,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    return SessionResponse(
        id=session.user.id,
        email=session.user.email,
        is_verified=session.user.is_verified,
        is_admin=session.user.is_admin,
        display_name=session.user.display_name,
        access_token=access_token,
    )


def _clear_session_cookies(response: Response) -> None:
    secure = get_settings().cookie_secure
    for name, path in ((ACCESS_COOKIE, ACCESS_COOKIE_PATH), (REFRESH_COOKIE, REFRESH_COOKIE_PATH)):
        response.delete_cookie(name, path=path, httponly=True, secure=secure, samesite="lax")


@router.post(
    "/signup",
    response_model=SessionResponse,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"description": EMAIL_UNAVAILABLE}},
)
async def signup(
    body: SignupRequest,
    response: Response,
    background_tasks: BackgroundTasks,
    db: DbSession,
    sender: Sender,
) -> SessionResponse:
    """Create an unverified account, sign the student in and email a verification link."""
    try:
        user, token = await auth_service.register_user(db, body.email, body.password)
    except auth_service.EmailUnavailableError:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=EMAIL_UNAVAILABLE) from None

    background_tasks.add_task(send_verification_email, sender, user.email, token)
    # Sign-up has no "Remember me", so this session ends with the browser.
    session = await session_service.start_session(db, user, remember_me=False)
    return _set_session_cookies(response, session)


@router.post(
    "/login",
    response_model=SessionResponse,
    responses={
        401: {"description": INVALID_CREDENTIALS},
        429: {"description": f"{TOO_MANY_ATTEMPTS}; see the Retry-After header"},
    },
)
async def login(
    body: LoginRequest, request: Request, response: Response, db: DbSession
) -> SessionResponse:
    """Log in with email and password. Unverified students can log in too, but only to reach
    "Check your email": other app routes answer 403 until the activation link is opened."""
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

    session = await session_service.start_session(db, user, body.remember_me)
    return _set_session_cookies(response, session)


@router.post(
    "/refresh",
    response_model=SessionResponse,
    responses={401: {"description": SESSION_EXPIRED}},
)
async def refresh(
    response: Response, db: DbSession, refresh_cookie: RefreshCookie = None
) -> SessionResponse | JSONResponse:
    """Swap the refresh cookie for a new one and a fresh access token. Each token works once."""
    try:
        if not refresh_cookie:
            raise session_service.InvalidRefreshTokenError
        session = await session_service.rotate_session(db, refresh_cookie)
    except session_service.InvalidRefreshTokenError:
        failed = JSONResponse({"detail": SESSION_EXPIRED}, status.HTTP_401_UNAUTHORIZED)
        _clear_session_cookies(failed)
        return failed
    return _set_session_cookies(response, session)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response, db: DbSession, refresh_cookie: RefreshCookie = None) -> None:
    """Revoke the refresh token and clear both cookies. Safe to call when already signed out."""
    if refresh_cookie:
        await session_service.revoke_session(db, refresh_cookie)
    _clear_session_cookies(response)


@router.get("/me", response_model=AuthUser, responses={401: {"description": "Not signed in"}})
async def me(user: Annotated[User, Depends(get_current_user)]) -> AuthUser:
    """The signed-in student; `is_verified` is false until the email link is clicked."""
    return AuthUser.model_validate(user)


@router.patch("/me", response_model=AuthUser, responses={403: {"description": "Not verified"}})
async def update_me(body: ProfileUpdate, user: VerifiedUser, db: DbSession) -> AuthUser:
    """#14: save the display name from the Profile page (blank clears it)."""
    return AuthUser.model_validate(
        await profile_service.set_display_name(db, user, body.display_name)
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


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def forgot_password(
    body: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: DbSession,
    sender: Sender,
) -> MessageResponse:
    """Email a reset link (#9). Same 202 whether or not the email has an account."""
    issued = await reset_service.request_password_reset(db, body.email)
    if issued is not None:
        user, token = issued
        background_tasks.add_task(send_password_reset_email, sender, user.email, token)
    return MessageResponse(message="If an account uses that email, we've sent a link")


@router.post(
    "/reset-password/check",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={400: {"description": INVALID_LINK}},
)
async def check_reset_password_link(body: ResetTokenRequest, db: DbSession) -> None:
    """Whether the reset link still works, so the page can show the form or "no longer works"."""
    try:
        await reset_service.check_reset_token(db, body.token)
    except reset_service.InvalidResetTokenError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=INVALID_LINK) from None


@router.post(
    "/reset-password",
    response_model=SessionResponse,
    responses={400: {"description": INVALID_LINK}},
)
async def reset_password(
    body: ResetPasswordRequest, request: Request, response: Response, db: DbSession
) -> SessionResponse:
    """Set a new password with the link from the email, then sign the student in (#9).

    The link works once. Other sessions are signed out. There is no "Remember me" on this page,
    so the new session ends with the browser.
    """
    ip = request.client.host if request.client else None
    try:
        user = await reset_service.reset_password(db, body.token, body.password, ip)
    except reset_service.InvalidResetTokenError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=INVALID_LINK) from None

    session = await session_service.start_session(db, user, remember_me=False)
    return _set_session_cookies(response, session)


def _clear_google_flow_cookie(response: Response) -> None:
    response.delete_cookie(
        GOOGLE_FLOW_COOKIE,
        path=GOOGLE_FLOW_COOKIE_PATH,
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite="lax",
    )


@router.get(
    "/google/start",
    response_class=RedirectResponse,
    status_code=status.HTTP_302_FOUND,
    responses={302: {"description": "To Google, or back with ?google_error=unavailable"}},
)
async def google_start(
    remember_me: bool = False,
    origin: Annotated[google_service.Origin, Query()] = "login",
) -> RedirectResponse:
    """Continue with Google (#10): the button navigates here and we redirect to Google.

    `origin` is the page the button was on, so an error comes back to that page. `remember_me`
    comes from the Sign in checkbox; sign-up has none, so that session ends with the browser.
    """
    flow = google_service.new_flow(remember_me, origin)
    try:
        url = google_service.authorization_url(flow)
    except google_service.GoogleUnavailableError as exc:
        return RedirectResponse(f"/{origin}?google_error={exc.code}", status.HTTP_302_FOUND)

    response = RedirectResponse(url, status.HTTP_302_FOUND)
    # SameSite=Lax still sends it on Google's top-level redirect back to the callback.
    response.set_cookie(
        GOOGLE_FLOW_COOKIE,
        google_service.encode_flow(flow),
        max_age=int(google_service.FLOW_LIFETIME.total_seconds()),
        path=GOOGLE_FLOW_COOKIE_PATH,
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite="lax",
    )
    return response


@router.get(
    "/google/callback",
    response_class=RedirectResponse,
    status_code=status.HTTP_302_FOUND,
    responses={
        302: {
            "description": "Signed in: to /check-email until the account is activated, then "
            "/onboarding (new account) or /checklist. Otherwise "
            "back to /login or /signup with ?google_error=cancelled|unverified|conflict|"
            "unavailable|failed"
        }
    },
)
async def google_callback(
    background_tasks: BackgroundTasks,
    db: DbSession,
    sender: Sender,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    flow_cookie: Annotated[str | None, Cookie(alias=GOOGLE_FLOW_COOKIE)] = None,
) -> RedirectResponse:
    """Where Google sends the student back. Signs them in with the same cookies as email log in."""
    flow = google_service.decode_flow(flow_cookie)
    try:
        # The state must match the cookie set by /start in this browser (stops login CSRF).
        if flow is None or not state or not secrets.compare_digest(state, flow.state):
            raise google_service.GoogleSignInError
        if error == "access_denied":
            raise google_service.GoogleCancelledError
        if error or not code:
            raise google_service.GoogleSignInError
        identity = await google_service.exchange_code(code, flow)
        user, created, token = await google_service.sign_in_with_google(db, identity)
    except google_service.GoogleSignInError as exc:
        origin = flow.origin if flow else "login"
        failed = RedirectResponse(f"/{origin}?google_error={exc.code}", status.HTTP_302_FOUND)
        _clear_google_flow_cookie(failed)
        return failed

    if token is not None:
        background_tasks.add_task(send_verification_email, sender, user.email, token)
    session = await session_service.start_session(db, user, flow.remember_me)
    # Until the activation link is opened the student waits on "Check your email"; after that a
    # new account starts onboarding and everyone else lands on the checklist.
    if not user.is_verified:
        target = "/check-email"
    else:
        target = "/onboarding" if created else "/checklist"
    response = RedirectResponse(target, status.HTTP_302_FOUND)
    _set_session_cookies(response, session)
    _clear_google_flow_cookie(response)
    return response
