import logging

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_token, verify_password
from app.models import EmailVerificationToken, User
from app.services import auth as auth_service
from tests.conftest import Outbox
from tests.helpers import VALID_PASSWORD, sign_up, token_from


async def test_signup_creates_unverified_account_and_signs_in(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    response = await sign_up(client)

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "student@dal.ca"
    assert body["is_verified"] is False
    assert body["access_token"]
    assert body["token_type"] == "bearer"
    assert "refresh_token" in response.cookies
    assert "access_token" in response.cookies

    user = await db.scalar(select(User))
    assert str(user.id).replace("-", "") == body["id"].replace("-", "")
    assert user.email == "student@dal.ca"
    assert user.email_verified_at is None
    assert user.created_at is not None


async def test_signup_sends_one_email_with_a_working_link(
    client: AsyncClient, outbox: Outbox
) -> None:
    await sign_up(client)

    assert len(outbox.messages) == 1
    message = outbox.messages[0]
    assert message.to == "student@dal.ca"
    assert "http://localhost:5173/verify-email?token=" in message.body

    response = await client.post("/api/v1/auth/verify-email", json={"token": token_from(message)})
    assert response.status_code == 200
    assert response.json()["is_verified"] is True


async def test_email_is_trimmed_and_lowercased(client: AsyncClient, db: AsyncSession) -> None:
    response = await sign_up(client, email="  Student@Dal.CA  ")

    assert response.status_code == 201
    assert response.json()["email"] == "student@dal.ca"
    assert await db.scalar(select(User.email)) == "student@dal.ca"


async def test_same_email_in_different_case_cannot_register_twice(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    first = await sign_up(client, email="Student@Dal.ca")
    second = await sign_up(client, email="student@dal.ca", password="other2026")

    assert first.status_code == 201
    assert second.status_code == 409
    assert await db.scalar(select(func.count()).select_from(User)) == 1
    assert len(outbox.messages) == 1


async def test_existing_email_gets_generic_message(client: AsyncClient) -> None:
    await sign_up(client)

    response = await sign_up(client)

    assert response.status_code == 409
    detail = response.json()["detail"]
    assert detail == "That email can't be used"
    for revealing in ("taken", "exists", "registered", "already"):
        assert revealing not in detail.lower()
    assert "refresh_token" not in response.cookies


async def test_existing_email_still_hashes_the_password(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await sign_up(client)
    calls: list[str] = []
    real_hash = auth_service.hash_password
    monkeypatch.setattr(auth_service, "hash_password", lambda pw: calls.append(pw) or real_hash(pw))

    response = await sign_up(client)

    assert response.status_code == 409
    assert len(calls) == 1, "a dummy hash keeps the response time close to a real sign-up"


@pytest.mark.parametrize(
    ("password", "message"),
    [
        ("abc123", "Password must be at least 8 characters."),
        ("", "Password must be at least 8 characters."),
        ("abcdefgh", "Password must contain at least one letter and one number."),
        ("12345678", "Password must contain at least one letter and one number."),
        ("a1" * 65, "Password must be at most 128 characters."),
    ],
)
async def test_weak_password_is_refused_with_a_clear_message(
    client: AsyncClient, db: AsyncSession, password: str, message: str
) -> None:
    response = await sign_up(client, password=password)

    assert response.status_code == 422
    errors = response.json()["detail"]
    assert [(e["loc"], e["msg"]) for e in errors] == [(["body", "password"], message)]
    assert await db.scalar(select(func.count()).select_from(User)) == 0


async def test_password_with_exactly_8_characters_is_accepted(client: AsyncClient) -> None:
    response = await sign_up(client, password="abcdefg1")

    assert response.status_code == 201


async def test_mismatched_confirm_password_is_refused(
    client: AsyncClient, db: AsyncSession
) -> None:
    response = await sign_up(client, confirm_password="maple2027")

    assert response.status_code == 422
    errors = response.json()["detail"]
    assert [(e["loc"], e["msg"]) for e in errors] == [
        (["body", "confirmPassword"], "Passwords do not match.")
    ]
    assert await db.scalar(select(func.count()).select_from(User)) == 0


async def test_missing_confirm_password_is_refused(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/signup", json={"email": "student@dal.ca", "password": VALID_PASSWORD}
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "confirmPassword"]


@pytest.mark.parametrize("email", ["not-an-email", "student@", "", "a" * 250 + "@dal.ca"])
async def test_invalid_email_is_refused(client: AsyncClient, email: str) -> None:
    response = await sign_up(client, email=email)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "email"]


async def test_database_never_contains_the_plain_text_password(
    client: AsyncClient, db: AsyncSession
) -> None:
    await sign_up(client)

    user = await db.scalar(select(User))
    stored_values = [str(getattr(user, c.key)) for c in User.__table__.columns]
    assert not any(VALID_PASSWORD in value for value in stored_values)
    assert user.password_hash.startswith("$argon2id$")
    assert verify_password(VALID_PASSWORD, user.password_hash)


async def test_only_the_token_hash_is_stored(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    await sign_up(client)
    token = token_from(outbox.messages[0])

    record = await db.scalar(select(EmailVerificationToken))
    assert record.token_hash == hash_token(token)
    assert token not in record.token_hash


async def test_failed_email_send_is_logged_and_signup_still_succeeds(
    client: AsyncClient, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    outbox.fail = True

    with caplog.at_level(logging.DEBUG):
        response = await sign_up(client)

    assert response.status_code == 201
    assert "Verification email could not be sent" in caplog.text


async def test_password_and_token_never_appear_in_logs(
    client: AsyncClient, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.DEBUG):
        await sign_up(client)
        token = token_from(outbox.messages[0])
        await client.post("/api/v1/auth/verify-email", json={"token": token})

    assert VALID_PASSWORD not in caplog.text
    assert token not in caplog.text
    assert "verify-email?token" not in caplog.text


async def test_validation_errors_do_not_echo_the_password(client: AsyncClient) -> None:
    response = await sign_up(client, password="weakpass", confirm_password="other-secret1")

    assert response.status_code == 422
    assert "weakpass" not in response.text
    assert "input" not in response.json()["detail"][0]
