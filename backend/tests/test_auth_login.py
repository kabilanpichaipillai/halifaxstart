from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LoginAttempt, RefreshToken, User
from tests.helpers import VALID_PASSWORD, age_login_attempts, log_in, me, sign_up

INVALID = "Invalid email or password"
TOO_MANY = "Too many attempts, try again later"


@pytest.fixture
async def student(client: AsyncClient) -> None:
    """A registered, unverified student, signed out again."""
    await sign_up(client)
    client.cookies.clear()


async def fail_times(client: AsyncClient, count: int, email: str = "student@dal.ca") -> None:
    for _ in range(count):
        assert (await log_in(client, email=email, password="wrong2026")).status_code == 401


@pytest.mark.usefixtures("student")
async def test_correct_credentials_log_the_student_in(
    client: AsyncClient, db: AsyncSession
) -> None:
    response = await log_in(client)

    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "student@dal.ca"
    assert body["access_token"]
    assert body["token_type"] == "bearer"
    assert "access_token" in response.cookies
    assert "refresh_token" in response.cookies
    assert (await me(client)).status_code == 200

    attempt = await db.scalar(select(LoginAttempt))
    assert attempt.email == "student@dal.ca"
    assert attempt.succeeded is True
    assert attempt.ip


@pytest.mark.usefixtures("student")
async def test_email_is_compared_in_lowercase(client: AsyncClient) -> None:
    response = await log_in(client, email="  STUDENT@Dal.ca ")

    assert response.status_code == 200
    assert response.json()["email"] == "student@dal.ca"


@pytest.mark.usefixtures("student")
async def test_wrong_password_and_unknown_email_get_the_identical_response(
    client: AsyncClient,
) -> None:
    wrong_password = await log_in(client, password="wrong2026")
    unknown_email = await log_in(client, email="nobody@dal.ca")

    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json() == {"detail": INVALID}
    assert "refresh_token" not in wrong_password.cookies
    assert "refresh_token" not in unknown_email.cookies


async def test_google_only_account_cannot_log_in_with_a_password(
    client: AsyncClient, db: AsyncSession
) -> None:
    db.add(User(email="google@dal.ca", password_hash=None, google_sub="g-123"))
    await db.commit()

    response = await log_in(client, email="google@dal.ca")

    assert response.status_code == 401
    assert response.json() == {"detail": INVALID}


@pytest.mark.usefixtures("student")
async def test_unverified_student_can_log_in_and_me_shows_not_verified(
    client: AsyncClient,
) -> None:
    assert (await log_in(client)).status_code == 200

    response = await me(client)

    assert response.status_code == 200
    assert response.json()["email"] == "student@dal.ca"
    assert response.json()["is_verified"] is False


@pytest.mark.usefixtures("student")
async def test_failed_attempts_are_recorded(client: AsyncClient, db: AsyncSession) -> None:
    await fail_times(client, 2)
    await log_in(client, email="nobody@dal.ca")

    attempts = (await db.scalars(select(LoginAttempt).order_by(LoginAttempt.id))).all()
    assert [(a.email, a.succeeded) for a in attempts] == [
        ("student@dal.ca", False),
        ("student@dal.ca", False),
        ("nobody@dal.ca", False),
    ]


@pytest.mark.usefixtures("student")
async def test_eleventh_failed_attempt_in_15_minutes_is_locked_out(client: AsyncClient) -> None:
    await fail_times(client, 10)

    response = await log_in(client, password="wrong2026")

    assert response.status_code == 429
    assert response.json() == {"detail": TOO_MANY}
    assert 0 < int(response.headers["Retry-After"]) <= 15 * 60


@pytest.mark.usefixtures("student")
async def test_lockout_refuses_even_the_correct_password(
    client: AsyncClient, db: AsyncSession
) -> None:
    await fail_times(client, 10)
    sessions_before = await db.scalar(select(func.count()).select_from(RefreshToken))

    response = await log_in(client)

    assert response.status_code == 429
    assert "refresh_token" not in response.cookies
    assert await db.scalar(select(func.count()).select_from(RefreshToken)) == sessions_before


async def test_unknown_email_is_locked_out_the_same_way(client: AsyncClient) -> None:
    await fail_times(client, 10, email="nobody@dal.ca")

    response = await log_in(client, email="nobody@dal.ca")

    assert response.status_code == 429


@pytest.mark.usefixtures("student")
async def test_lockout_is_per_email(client: AsyncClient) -> None:
    await sign_up(client, email="other@dal.ca")
    await fail_times(client, 10, email="other@dal.ca")

    assert (await log_in(client)).status_code == 200


@pytest.mark.usefixtures("student")
async def test_nine_failures_do_not_lock_out(client: AsyncClient) -> None:
    await fail_times(client, 9)

    assert (await log_in(client)).status_code == 200


@pytest.mark.usefixtures("student")
async def test_failures_older_than_15_minutes_do_not_count(
    client: AsyncClient, db: AsyncSession
) -> None:
    await fail_times(client, 9)
    await age_login_attempts(db, timedelta(minutes=15, seconds=1))
    await fail_times(client, 1)

    assert (await log_in(client)).status_code == 200


@pytest.mark.usefixtures("student")
async def test_lockout_ends_after_15_minutes(client: AsyncClient, db: AsyncSession) -> None:
    await fail_times(client, 10)
    assert (await log_in(client)).status_code == 429

    await age_login_attempts(db, timedelta(minutes=15, seconds=1))

    assert (await log_in(client)).status_code == 200


@pytest.mark.usefixtures("student")
async def test_successful_log_in_resets_the_failure_count(client: AsyncClient) -> None:
    await fail_times(client, 9)
    assert (await log_in(client)).status_code == 200

    await fail_times(client, 9)

    assert (await log_in(client)).status_code == 200


@pytest.mark.usefixtures("student")
async def test_remember_me_also_accepted_in_camel_case(
    client: AsyncClient, db: AsyncSession
) -> None:
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": "student@dal.ca", "password": VALID_PASSWORD, "rememberMe": True},
    )

    assert response.status_code == 200
    token = await db.scalar(select(RefreshToken).order_by(RefreshToken.id.desc()))
    assert token.remember_me is True


@pytest.mark.parametrize(
    "body",
    [
        {"email": "", "password": VALID_PASSWORD},
        {"email": "student@dal.ca", "password": ""},
        {"email": "student@dal.ca"},
    ],
)
async def test_missing_fields_are_validation_errors(client: AsyncClient, body: dict) -> None:
    response = await client.post("/api/v1/auth/login", json=body)

    assert response.status_code == 422
    assert VALID_PASSWORD not in response.text
