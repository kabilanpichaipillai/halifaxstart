"""Continue with Google (#10): OAuth 2.0 authorization code flow with PKCE, done on the server.

The browser goes to /auth/google/start, which redirects to Google with a random `state` and
`nonce`. Those, the PKCE verifier and the student's choices travel in a short-lived signed cookie,
so nothing is stored in the database until Google sends the student back to /auth/google/callback.
"""

import base64
import hashlib
import secrets
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from urllib.parse import urlencode

import httpx
import jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.core.config import get_settings
from app.core.jwt_tokens import JWT_ALGORITHM
from app.core.url_tokens import generate_url_token
from app.models import User
from app.services.auth import issue_verification_token
from app.services.sessions import revoke_all_sessions

GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"]
FLOW_TOKEN_TYPE = "google_oauth"
FLOW_LIFETIME = timedelta(minutes=10)

# Which page the button was on, so errors are shown where the student started.
Origin = Literal["login", "signup"]


# What the web app is told as ?google_error=, so it can say what went wrong.
GoogleErrorCode = Literal["failed", "unavailable", "cancelled", "unverified", "conflict"]
FAILED: GoogleErrorCode = "failed"
UNAVAILABLE: GoogleErrorCode = "unavailable"  # Google sign-in is not configured
CANCELLED: GoogleErrorCode = "cancelled"  # the student pressed Cancel at Google
UNVERIFIED: GoogleErrorCode = "unverified"  # Google has not verified the email
CONFLICT: GoogleErrorCode = "conflict"  # the email's account is linked to another Google account


class GoogleSignInError(Exception):
    """Any way the round trip can fail. #176: one type with a code, not a subclass per code."""

    def __init__(self, code: GoogleErrorCode = FAILED) -> None:
        super().__init__(code)
        self.code = code


@dataclass
class GoogleFlow:
    """What /start remembers for /callback (inside a signed cookie, never in the URL)."""

    state: str
    nonce: str
    code_verifier: str
    remember_me: bool
    origin: Origin


@dataclass
class GoogleIdentity:
    sub: str
    email: str
    email_verified: bool


# RFC 7636 wants a 43-128 character verifier; 64 random bytes encode to 86.
PKCE_VERIFIER_BYTES = 64
# Google's token endpoint usually answers in well under a second; past this, sign-in says
# Google is unavailable instead of hanging.
GOOGLE_HTTP_TIMEOUT_SECONDS = 10


def new_flow(remember_me: bool, origin: Origin) -> GoogleFlow:
    return GoogleFlow(
        state=generate_url_token(),
        nonce=generate_url_token(),
        code_verifier=secrets.token_urlsafe(PKCE_VERIFIER_BYTES),
        remember_me=remember_me,
        origin=origin,
    )


def encode_flow(flow: GoogleFlow) -> str:
    now = datetime.now(UTC)
    payload = {
        "type": FLOW_TOKEN_TYPE,
        "state": flow.state,
        "nonce": flow.nonce,
        "cv": flow.code_verifier,
        "rm": flow.remember_me,
        "origin": flow.origin,
        "iat": now,
        "exp": now + FLOW_LIFETIME,
    }
    return jwt.encode(payload, get_settings().secret_key, algorithm=JWT_ALGORITHM)


def decode_flow(token: str | None) -> GoogleFlow | None:
    """The flow from the cookie, or None when it is missing, tampered with or older than 10 min."""
    if not token:
        return None
    # The callback treats a missing flow as a cancelled sign-in.
    with suppress(jwt.PyJWTError, KeyError):
        payload = jwt.decode(token, get_settings().secret_key, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != FLOW_TOKEN_TYPE:
            return None
        origin = payload["origin"] if payload.get("origin") in ("login", "signup") else "login"
        return GoogleFlow(
            state=payload["state"],
            nonce=payload["nonce"],
            code_verifier=payload["cv"],
            remember_me=bool(payload["rm"]),
            origin=origin,
        )
    return None


def is_enabled() -> bool:
    """Google sign-in works only once both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set."""
    return get_settings().google_enabled


def authorization_url(flow: GoogleFlow) -> str:
    settings = get_settings()
    if not is_enabled():
        raise GoogleSignInError(UNAVAILABLE)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(flow.code_verifier.encode()).digest())
        .rstrip(b"=")
        .decode()
    )
    query = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_callback_url,
        "response_type": "code",
        "scope": "openid email",
        "state": flow.state,
        "nonce": flow.nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        # Lets a student with several Google accounts choose which one to use.
        "prompt": "select_account",
    }
    return f"{GOOGLE_AUTHORIZE_URL}?{urlencode(query)}"


async def exchange_code(code: str, flow: GoogleFlow) -> GoogleIdentity:
    """Swap the authorization code for an ID token and read the student's Google identity."""
    settings = get_settings()
    if not settings.google_enabled:
        raise GoogleSignInError(UNAVAILABLE)
    try:
        async with httpx.AsyncClient(timeout=GOOGLE_HTTP_TIMEOUT_SECONDS) as client:
            response = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret,
                    "redirect_uri": settings.google_callback_url,
                    "grant_type": "authorization_code",
                    "code_verifier": flow.code_verifier,
                },
            )
    except httpx.HTTPError:
        raise GoogleSignInError from None
    if response.status_code != httpx.codes.OK:
        raise GoogleSignInError
    id_token = response.json().get("id_token")
    if not isinstance(id_token, str):
        raise GoogleSignInError
    return read_id_token(id_token, flow.nonce)


def _is_filled(claim: object) -> bool:
    """Google's sub and email claims must be non-empty strings."""
    return isinstance(claim, str) and bool(claim)


def read_id_token(id_token: str, nonce: str) -> GoogleIdentity:
    """Check the ID token's audience, issuer, expiry and nonce.

    The signature is not checked: the token came straight from Google's token endpoint over TLS,
    authenticated with our client secret, which OpenID Connect Core 3.1.3.7 accepts in its place.
    """
    try:
        claims = jwt.decode(
            id_token,
            options={
                "verify_signature": False,
                "verify_exp": True,
                "verify_aud": True,
                "verify_iss": True,
            },
            audience=get_settings().google_client_id,
            issuer=GOOGLE_ISSUERS,
        )
    except jwt.PyJWTError:
        raise GoogleSignInError from None
    if not secrets.compare_digest(str(claims.get("nonce", "")), nonce):
        raise GoogleSignInError
    sub, email = claims.get("sub"), claims.get("email")
    if not (_is_filled(sub) and _is_filled(email)):
        raise GoogleSignInError
    return GoogleIdentity(
        sub=sub,
        email=email.strip().lower(),
        email_verified=claims.get("email_verified") is True,
    )


async def sign_in_with_google(
    db: AsyncSession, identity: GoogleIdentity
) -> tuple[User, bool, str | None]:
    """Find or create the student's account.

    Returns the user, whether it was just created, and the raw activation token to email when one
    was issued. Like an email sign-up, a new account starts unverified: the student opens the
    activation link in their inbox before they can use the rest of the app.

    A Google account seen before signs straight in. Otherwise the Google email links to the
    account with that email, or a new account (no password) is created.
    """
    if not identity.email_verified:
        raise GoogleSignInError(UNVERIFIED)

    user = await db.scalar(select(User).where(User.google_sub == identity.sub))
    if user is not None:
        return user, False, None

    now = utcnow()
    user = await db.scalar(select(User).where(User.email == identity.email).with_for_update())
    if user is not None:
        if user.google_sub is not None:
            await db.rollback()
            raise GoogleSignInError(CONFLICT)
        user.google_sub = identity.sub
        token = None
        if not user.is_verified:
            # Nobody proved they own this inbox when the password was set. Drop that password and
            # its sessions so an account pre-registered with someone else's email can't be used
            # to get into theirs ("Forgot password" sets a new one), and send a fresh activation
            # link to the inbox, which replaces any earlier one.
            user.password_hash = None
            await revoke_all_sessions(db, user.id, now)
            token = await issue_verification_token(db, user)
        await db.commit()
        return user, False, token

    user = User(email=identity.email, google_sub=identity.sub)
    db.add(user)
    try:
        await db.flush()
        token = await issue_verification_token(db, user)
        await db.commit()
    except IntegrityError:
        # Lost a race with a sign-up or another Google sign-in for the same email or account.
        await db.rollback()
        raise GoogleSignInError from None
    return user, True, token
