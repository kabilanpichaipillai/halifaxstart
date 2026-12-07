import re
from datetime import date, timedelta

from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmailToken, LoginAttempt
from app.services.email import OutgoingEmail
from app.services.onboarding import today_in_halifax

VALID_PASSWORD = "maple2026"


async def sign_up(
    client: AsyncClient,
    email: str = "student@dal.ca",
    password: str = VALID_PASSWORD,
    confirm_password: str | None = None,
) -> Response:
    return await client.post(
        "/api/v1/auth/signup",
        json={
            "email": email,
            "password": password,
            "confirmPassword": password if confirm_password is None else confirm_password,
        },
    )


def token_from(email: OutgoingEmail) -> str:
    match = re.search(r"/verify-email\?token=([A-Za-z0-9_\-]+)", email.body)
    assert match, "verification email has no link"
    return match.group(1)


async def verify(client: AsyncClient, token: str) -> Response:
    return await client.post("/api/v1/auth/verify-email", json={"token": token})


async def resend(client: AsyncClient, headers: dict[str, str] | None = None) -> Response:
    return await client.post("/api/v1/auth/resend-verification", headers=headers)


async def age_tokens(db: AsyncSession, by: timedelta) -> None:
    """Move every verification token back in time, as if it was sent `by` ago."""
    for record in await db.scalars(select(EmailToken)):
        record.created_at -= by
        record.expires_at -= by
    await db.commit()


async def log_in(
    client: AsyncClient,
    email: str = "student@dal.ca",
    password: str = VALID_PASSWORD,
    remember_me: bool = False,
) -> Response:
    return await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password, "remember_me": remember_me},
    )


async def refresh(client: AsyncClient, token: str | None = None) -> Response:
    """Refresh with the cookie jar, or with only `token` as the refresh cookie when given."""
    if token is None:
        return await client.post("/api/v1/auth/refresh")
    client.cookies.clear()
    return await client.post("/api/v1/auth/refresh", headers={"Cookie": f"refresh_token={token}"})


async def me(client: AsyncClient) -> Response:
    return await client.get("/api/v1/auth/me")


def close_browser(client: AsyncClient) -> None:
    """Drop cookies without an expiry, as a browser does when it closes."""
    client.cookies.jar.clear_session_cookies()


def set_cookie_header(response: Response, name: str) -> str:
    headers = [h for h in response.headers.get_list("set-cookie") if h.startswith(f"{name}=")]
    assert len(headers) == 1, f"expected one Set-Cookie for {name}"
    return headers[0]


async def age_login_attempts(db: AsyncSession, by: timedelta) -> None:
    """Move every recorded log-in attempt back in time."""
    for attempt in await db.scalars(select(LoginAttempt)):
        attempt.attempted_at -= by
    await db.commit()


async def complete_onboarding(
    client: AsyncClient,
    school: str,
    international: bool,
    home_country: str = "CA",
    arrival: date | None = None,
) -> None:
    """Answer and finish the five onboarding questions for the signed-in student (#13)."""
    schools = {s["short_name"]: s["id"] for s in (await client.get("/api/v1/schools")).json()}
    answers = {
        "school_id": schools[school],
        "arrival_date": (arrival or today_in_halifax()).isoformat(),
        "home_country": home_country,
        "is_international": international,
    }
    response = await client.patch(
        "/api/v1/onboarding", json={"answers": answers, "current_step": "international"}
    )
    assert response.status_code == 200, response.text
    assert (await client.post("/api/v1/onboarding/complete")).status_code == 200


# A test office (placeholder address and 555 number): open 08:30-16:00 on weekdays, shut at
# weekends and on Christmas Day. Used by the task page, place page and visit pack tests.
WEEKDAY = [{"opens": "08:30", "closes": "16:00"}]
# Its own slug: the seed already has the real Halifax office as service-canada-halifax.
SERVICE_CANADA = {
    "slug": "test-service-canada",
    "name": "Service Canada Centre",
    "type": "government",
    "address": "1 Test Street, Halifax, NS",
    "phone": "902-555-0170",
    "operating_hours": {
        "mon": WEEKDAY,
        "tue": WEEKDAY,
        "wed": WEEKDAY,
        "thu": WEEKDAY,
        "fri": WEEKDAY,
        "sat": [],
        "sun": [],
    },
    "holiday_closures": [{"date": "2026-12-25", "name": "Christmas Day"}],
}
