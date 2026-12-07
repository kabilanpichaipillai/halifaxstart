"""Continue with Google (#10)."""

import base64
import hashlib
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import httpx
import jwt
import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import RefreshToken, User
from app.services import google_auth as google_service
from tests.conftest import Outbox
from tests.helpers import (
    VALID_PASSWORD,
    log_in,
    me,
    set_cookie_header,
    sign_up,
    token_from,
    verify,
)

CLIENT_ID = "client-123.apps.googleusercontent.com"
GOOGLE_SUB = "google-sub-1"


@pytest.fixture(autouse=True)
def google_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "google_client_id", CLIENT_ID)
    monkeypatch.setattr(settings, "google_client_secret", "secret")
    monkeypatch.setattr(settings, "google_redirect_uri", None)


class FakeGoogle:
    """Stands in for Google's token endpoint; `claims` go into the ID token it returns."""

    def __init__(self) -> None:
        self.claims: dict = {"email": "amara@gmail.com", "email_verified": True}
        self.status_code = 200
        self.requests: list[dict[str, list[str]]] = []
        self.nonce = ""
        self.unreachable = False
        self.sends_id_token = True

    def id_token(self) -> str:
        now = datetime.now(UTC)
        claims = {
            "iss": "https://accounts.google.com",
            "aud": CLIENT_ID,
            "sub": GOOGLE_SUB,
            "nonce": self.nonce,
            "iat": now,
            "exp": now + timedelta(minutes=5),
            **self.claims,
        }
        return jwt.encode(claims, "google-signing-key-that-we-never-check", algorithm="HS256")

    def handle(self, request: httpx.Request) -> httpx.Response:
        assert str(request.url) == google_service.GOOGLE_TOKEN_URL
        self.requests.append(parse_qs(request.content.decode()))
        if self.unreachable:
            raise httpx.ConnectError("Google can't be reached", request=request)
        if self.status_code != 200:
            return httpx.Response(self.status_code, json={"error": "invalid_grant"})
        if not self.sends_id_token:
            return httpx.Response(200, json={"access_token": "only-an-access-token"})
        return httpx.Response(200, json={"id_token": self.id_token()})


@pytest.fixture
def google(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> FakeGoogle:
    fake = FakeGoogle()
    real_client: Callable[..., httpx.AsyncClient] = httpx.AsyncClient
    monkeypatch.setattr(
        google_service.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=httpx.MockTransport(fake.handle), **kwargs),
    )
    return fake


async def start(client: AsyncClient, origin: str = "login", remember_me: bool = False) -> Response:
    return await client.get(
        "/api/v1/auth/google/start",
        params={"origin": origin, "remember_me": str(remember_me).lower()},
    )


def google_query(response: Response) -> dict[str, str]:
    return {
        key: values[0]
        for key, values in parse_qs(urlsplit(response.headers["location"]).query).items()
    }


async def round_trip(
    client: AsyncClient,
    google: FakeGoogle,
    origin: str = "login",
    remember_me: bool = False,
    **callback_params: str,
) -> Response:
    """Press the button, "sign in at Google", and follow Google's redirect back to the callback."""
    started = await start(client, origin, remember_me)
    assert started.status_code == 302
    query = google_query(started)
    google.nonce = query["nonce"]
    params = {"code": "auth-code", "state": query["state"], **callback_params}
    return await client.get("/api/v1/auth/google/callback", params=params)


async def user_by_email(db: AsyncSession, email: str) -> User | None:
    db.expire_all()
    return await db.scalar(select(User).where(User.email == email))


async def test_start_redirects_to_google_with_state_nonce_and_pkce(client: AsyncClient) -> None:
    response = await start(client)

    assert response.status_code == 302
    assert response.headers["location"].startswith(google_service.GOOGLE_AUTHORIZE_URL)
    query = google_query(response)
    assert query["client_id"] == CLIENT_ID
    assert query["redirect_uri"] == "http://localhost:5173/api/v1/auth/google/callback"
    assert query["response_type"] == "code"
    assert query["scope"] == "openid email"
    assert query["code_challenge_method"] == "S256"
    assert query["state"] and query["nonce"] and query["code_challenge"]
    cookie = set_cookie_header(response, "google_oauth")
    assert "HttpOnly" in cookie
    assert "Path=/api/v1/auth/google" in cookie
    assert "samesite=lax" in cookie.lower()


async def test_start_uses_the_configured_redirect_uri(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "google_redirect_uri", "https://hfxstart.ca/cb")
    assert google_query(await start(client))["redirect_uri"] == "https://hfxstart.ca/cb"


async def test_start_without_google_configured_returns_to_the_page(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "google_client_id", None)

    response = await start(client, origin="signup")

    assert response.status_code == 302
    assert response.headers["location"] == "/signup?google_error=unavailable"


async def test_start_rejects_an_unknown_origin(client: AsyncClient) -> None:
    response = await client.get("/api/v1/auth/google/start", params={"origin": "evil.com"})
    assert response.status_code == 422


async def test_new_google_account_is_signed_in_and_sent_an_activation_link(
    client: AsyncClient, google: FakeGoogle, db: AsyncSession, outbox: Outbox
) -> None:
    google.claims["email"] = "  Amara@Gmail.com "

    response = await round_trip(client, google, origin="signup")

    assert response.status_code == 302
    assert response.headers["location"] == "/check-email"
    current = await me(client)
    assert current.status_code == 200
    assert current.json()["email"] == "amara@gmail.com"
    assert current.json()["is_verified"] is False
    user = await user_by_email(db, "amara@gmail.com")
    assert user.google_sub == GOOGLE_SUB
    assert user.password_hash is None
    assert user.display_name is None
    assert [message.to for message in outbox.messages] == ["amara@gmail.com"]


async def test_google_account_can_use_the_app_after_opening_the_link(
    client: AsyncClient, google: FakeGoogle, outbox: Outbox
) -> None:
    await round_trip(client, google, origin="signup")
    assert (await client.get("/api/v1/onboarding")).status_code == 403

    assert (await verify(client, token_from(outbox.messages[-1]))).status_code == 200

    assert (await me(client)).json()["is_verified"] is True
    assert (await client.get("/api/v1/onboarding")).status_code == 200


async def test_token_exchange_sends_the_code_and_pkce_verifier(
    client: AsyncClient, google: FakeGoogle
) -> None:
    started = await start(client)
    query = google_query(started)
    google.nonce = query["nonce"]

    await client.get(
        "/api/v1/auth/google/callback", params={"code": "auth-code", "state": query["state"]}
    )

    sent = google.requests[0]
    assert sent["code"] == ["auth-code"]
    assert sent["grant_type"] == ["authorization_code"]
    assert sent["client_id"] == [CLIENT_ID]
    assert sent["redirect_uri"] == ["http://localhost:5173/api/v1/auth/google/callback"]
    # PKCE S256: the challenge sent to Google is the hash of the verifier sent with the code.
    digest = hashlib.sha256(sent["code_verifier"][0].encode()).digest()
    assert base64.urlsafe_b64encode(digest).rstrip(b"=").decode() == query["code_challenge"]


async def test_returning_google_user_lands_on_the_checklist(
    client: AsyncClient, google: FakeGoogle, db: AsyncSession, outbox: Outbox
) -> None:
    assert (await round_trip(client, google)).headers["location"] == "/check-email"
    assert (await verify(client, token_from(outbox.messages[-1]))).status_code == 200
    client.cookies.clear()
    # Changing the Gmail address later doesn't create a second account.
    google.claims["email"] = "amara.new@gmail.com"

    response = await round_trip(client, google)

    assert response.headers["location"] == "/checklist"
    assert (await me(client)).json()["email"] == "amara@gmail.com"
    assert len((await db.scalars(select(User))).all()) == 1
    # Only the first sign-in sends an activation link.
    assert len(outbox.messages) == 1


async def test_returning_google_user_who_never_activated_still_waits(
    client: AsyncClient, google: FakeGoogle, outbox: Outbox
) -> None:
    await round_trip(client, google)
    client.cookies.clear()

    response = await round_trip(client, google)

    assert response.headers["location"] == "/check-email"
    assert (await me(client)).json()["is_verified"] is False
    assert len(outbox.messages) == 1


async def test_links_to_a_verified_password_account_with_the_same_email(
    client: AsyncClient, google: FakeGoogle, db: AsyncSession, outbox: Outbox
) -> None:
    assert (await sign_up(client, "amara@gmail.com")).status_code == 201
    assert (await verify(client, token_from(outbox.messages[-1]))).status_code == 200
    client.cookies.clear()

    response = await round_trip(client, google)

    assert response.headers["location"] == "/checklist"
    assert (await me(client)).json()["email"] == "amara@gmail.com"
    linked = await user_by_email(db, "amara@gmail.com")
    assert linked.google_sub == GOOGLE_SUB
    # The student can still sign in with their password too.
    client.cookies.clear()
    assert (await log_in(client, "amara@gmail.com", VALID_PASSWORD)).status_code == 200


async def test_linking_an_unverified_account_drops_its_password_and_sessions(
    client: AsyncClient, google: FakeGoogle, db: AsyncSession, outbox: Outbox
) -> None:
    # Someone signed up with this email but never proved they own the inbox.
    assert (await sign_up(client, "amara@gmail.com")).status_code == 201
    first_link = token_from(outbox.messages[-1])
    client.cookies.clear()

    response = await round_trip(client, google)

    assert response.headers["location"] == "/check-email"
    user = await user_by_email(db, "amara@gmail.com")
    assert user.google_sub == GOOGLE_SUB
    assert user.password_hash is None
    assert not user.is_verified
    # A fresh activation link replaces the one sent at sign-up.
    assert len(outbox.messages) == 2
    assert (await verify(client, first_link)).status_code == 400
    assert (await verify(client, token_from(outbox.messages[-1]))).status_code == 200
    tokens = (await db.scalars(select(RefreshToken).where(RefreshToken.user_id == user.id))).all()
    # The sign-up session is revoked; only the new Google session is live.
    assert sum(token.revoked_at is None for token in tokens) == 1
    client.cookies.clear()
    assert (await log_in(client, "amara@gmail.com", VALID_PASSWORD)).status_code == 401


async def test_unverified_google_email_is_refused(
    client: AsyncClient, google: FakeGoogle, db: AsyncSession
) -> None:
    google.claims["email_verified"] = False

    response = await round_trip(client, google, origin="signup")

    assert response.headers["location"] == "/signup?google_error=unverified"
    assert await user_by_email(db, "amara@gmail.com") is None
    assert (await me(client)).status_code == 401


async def test_email_linked_to_another_google_account_is_refused(
    client: AsyncClient, google: FakeGoogle, db: AsyncSession
) -> None:
    db.add(User(email="amara@gmail.com", google_sub="someone-else"))
    await db.commit()

    response = await round_trip(client, google)

    assert response.headers["location"] == "/login?google_error=conflict"
    assert (await me(client)).status_code == 401


async def test_cancelling_at_google_returns_to_the_page(
    client: AsyncClient, google: FakeGoogle
) -> None:
    response = await round_trip(client, google, origin="signup", error="access_denied")

    assert response.headers["location"] == "/signup?google_error=cancelled"
    assert google.requests == []


async def test_state_must_match_the_cookie(client: AsyncClient, google: FakeGoogle) -> None:
    response = await round_trip(client, google, state="forged")

    assert response.headers["location"] == "/login?google_error=failed"
    assert google.requests == []
    assert (await me(client)).status_code == 401


async def test_callback_without_the_flow_cookie_fails(
    client: AsyncClient, google: FakeGoogle
) -> None:
    started = await start(client)
    client.cookies.clear()

    response = await client.get(
        "/api/v1/auth/google/callback",
        params={"code": "auth-code", "state": google_query(started)["state"]},
    )

    assert response.headers["location"] == "/login?google_error=failed"


@pytest.mark.parametrize(
    "claims",
    [{"aud": "someone-elses-client"}, {"iss": "https://evil.example"}, {"nonce": "replayed"}],
)
async def test_id_token_for_another_client_or_request_is_refused(
    client: AsyncClient, google: FakeGoogle, claims: dict
) -> None:
    google.claims.update(claims)

    response = await round_trip(client, google)

    assert response.headers["location"] == "/login?google_error=failed"
    assert (await me(client)).status_code == 401


async def test_expired_id_token_is_refused(client: AsyncClient, google: FakeGoogle) -> None:
    google.claims["exp"] = datetime.now(UTC) - timedelta(minutes=1)
    assert (await round_trip(client, google)).headers["location"] == "/login?google_error=failed"


async def test_token_endpoint_error_fails(client: AsyncClient, google: FakeGoogle) -> None:
    google.status_code = 400
    assert (await round_trip(client, google)).headers["location"] == "/login?google_error=failed"


@pytest.mark.parametrize(
    "callback_params",
    [{"error": "server_error"}, {"code": ""}],
    ids=["google-reports-an-error", "no-code"],
)
async def test_a_callback_without_a_usable_code_fails(
    client: AsyncClient, google: FakeGoogle, callback_params: dict
) -> None:
    response = await round_trip(client, google, **callback_params)

    assert response.headers["location"] == "/login?google_error=failed"
    assert google.requests == []


@pytest.mark.parametrize("claims", [{"sub": ""}, {"email": None}], ids=["no-google-id", "no-email"])
async def test_id_token_without_an_identity_is_refused(
    client: AsyncClient, google: FakeGoogle, claims: dict
) -> None:
    google.claims.update(claims)

    response = await round_trip(client, google)

    assert response.headers["location"] == "/login?google_error=failed"
    assert (await me(client)).status_code == 401


async def test_google_unreachable_fails(client: AsyncClient, google: FakeGoogle) -> None:
    google.unreachable = True
    assert (await round_trip(client, google)).headers["location"] == "/login?google_error=failed"


async def test_token_response_without_an_id_token_fails(
    client: AsyncClient, google: FakeGoogle
) -> None:
    google.sends_id_token = False
    assert (await round_trip(client, google)).headers["location"] == "/login?google_error=failed"


async def test_google_switched_off_before_the_callback_says_unavailable(
    client: AsyncClient, google: FakeGoogle, monkeypatch: pytest.MonkeyPatch
) -> None:
    started = await start(client)
    monkeypatch.setattr(get_settings(), "google_client_id", None)

    response = await client.get(
        "/api/v1/auth/google/callback",
        params={"code": "auth-code", "state": google_query(started)["state"]},
    )

    assert response.headers["location"] == "/login?google_error=unavailable"
    assert google.requests == []


async def test_callback_clears_the_flow_cookie(client: AsyncClient, google: FakeGoogle) -> None:
    response = await round_trip(client, google)
    assert 'google_oauth=""' in set_cookie_header(response, "google_oauth")


async def test_remember_me_keeps_the_session_for_30_days(
    client: AsyncClient, google: FakeGoogle
) -> None:
    response = await round_trip(client, google, remember_me=True)
    assert "Max-Age" in set_cookie_header(response, "refresh_token")


async def test_without_remember_me_the_session_ends_with_the_browser(
    client: AsyncClient, google: FakeGoogle
) -> None:
    response = await round_trip(client, google)
    assert "Max-Age" not in set_cookie_header(response, "refresh_token")
    assert "Max-Age" not in set_cookie_header(response, "access_token")
