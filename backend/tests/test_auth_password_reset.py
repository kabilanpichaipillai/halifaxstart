import re
from datetime import timedelta

from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.url_tokens import hash_token
from app.models import EmailToken, User
from app.services.email import OutgoingEmail
from tests.conftest import Outbox
from tests.helpers import (
    VALID_PASSWORD,
    age_tokens,
    close_browser,
    log_in,
    me,
    refresh,
    set_cookie_header,
    sign_up,
    token_from,
)

NEW_PASSWORD = "harbour2027"
INVALID = "This link is invalid or expired"
SENT = {"message": "If an account uses that email, we've sent a link"}


def reset_token_from(email: OutgoingEmail) -> str:
    match = re.search(r"/reset-password\?token=([A-Za-z0-9_\-]+)", email.body)
    assert match, "reset email has no link"
    return match.group(1)


async def forgot(client: AsyncClient, email: str = "student@dal.ca") -> Response:
    return await client.post("/api/v1/auth/forgot-password", json={"email": email})


async def check(client: AsyncClient, token: str) -> Response:
    return await client.post("/api/v1/auth/reset-password/check", json={"token": token})


async def reset(client: AsyncClient, token: str, password: str = NEW_PASSWORD) -> Response:
    return await client.post(
        "/api/v1/auth/reset-password", json={"token": token, "password": password}
    )


async def student_with_reset_link(client: AsyncClient, outbox: Outbox) -> str:
    """Register (signed out afterwards), ask for a reset link and return its token."""
    await sign_up(client)
    client.cookies.clear()
    assert (await forgot(client)).status_code == 202
    return reset_token_from(outbox.messages[-1])


async def test_forgot_password_emails_one_reset_link(client: AsyncClient, outbox: Outbox) -> None:
    await sign_up(client)

    response = await forgot(client)

    assert response.status_code == 202
    assert response.json() == SENT
    assert len(outbox.messages) == 2  # verification from sign-up, then the reset link
    message = outbox.messages[1]
    assert message.to == "student@dal.ca"
    assert message.subject == "Reset your HfxStart password"
    assert "expires in 1 hour" in message.body
    assert message.body.count("http://localhost:5173/reset-password?token=") == 1


async def test_unknown_email_gets_the_identical_response_and_no_email(
    client: AsyncClient, outbox: Outbox
) -> None:
    await sign_up(client)
    known = await forgot(client)

    unknown = await forgot(client, "nobody@dal.ca")

    assert (unknown.status_code, unknown.json()) == (known.status_code, known.json())
    assert [m.to for m in outbox.messages].count("nobody@dal.ca") == 0


async def test_email_is_trimmed_and_lowercased(client: AsyncClient, outbox: Outbox) -> None:
    await sign_up(client)

    assert (await forgot(client, "  Student@DAL.ca ")).status_code == 202

    assert outbox.messages[-1].to == "student@dal.ca"
    assert "/reset-password?token=" in outbox.messages[-1].body


async def test_invalid_email_is_a_validation_error(client: AsyncClient) -> None:
    assert (await forgot(client, "not-an-email")).status_code == 422


async def test_link_is_valid_for_1_hour(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    token = await student_with_reset_link(client, outbox)

    record = await db.scalar(select(EmailToken).where(EmailToken.purpose == "reset"))
    assert record.expires_at - record.created_at == timedelta(hours=1)

    await age_tokens(db, timedelta(minutes=59))
    assert (await check(client, token)).status_code == 204


async def test_link_older_than_1_hour_no_longer_works(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    token = await student_with_reset_link(client, outbox)
    await age_tokens(db, timedelta(hours=1, seconds=1))

    checked = await check(client, token)
    used = await reset(client, token)

    assert (checked.status_code, checked.json()["detail"]) == (400, INVALID)
    assert (used.status_code, used.json()["detail"]) == (400, INVALID)


async def test_check_does_not_use_up_the_link(client: AsyncClient, outbox: Outbox) -> None:
    token = await student_with_reset_link(client, outbox)

    assert (await check(client, token)).status_code == 204
    assert (await check(client, token)).status_code == 204
    assert (await reset(client, token)).status_code == 200


async def test_unknown_token_is_refused(client: AsyncClient) -> None:
    assert (await check(client, "made-up")).status_code == 400
    assert (await reset(client, "made-up")).status_code == 400


async def test_saving_signs_the_student_in_with_a_browser_session(
    client: AsyncClient, outbox: Outbox
) -> None:
    token = await student_with_reset_link(client, outbox)

    response = await reset(client, token)

    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "student@dal.ca"
    assert body["access_token"]
    assert (await me(client)).json()["email"] == "student@dal.ca"
    # No "Remember me" on this page: the cookies end with the browser.
    assert "max-age" not in set_cookie_header(response, "refresh_token").lower()
    close_browser(client)
    assert (await me(client)).status_code == 401


async def test_new_password_replaces_the_old_one(client: AsyncClient, outbox: Outbox) -> None:
    token = await student_with_reset_link(client, outbox)
    await reset(client, token)
    client.cookies.clear()

    assert (await log_in(client, password=VALID_PASSWORD)).status_code == 401
    assert (await log_in(client, password=NEW_PASSWORD)).status_code == 200


async def test_link_works_only_once(client: AsyncClient, outbox: Outbox) -> None:
    token = await student_with_reset_link(client, outbox)
    assert (await reset(client, token)).status_code == 200

    assert (await check(client, token)).status_code == 400
    assert (await reset(client, token, "another2028")).status_code == 400


async def test_new_link_replaces_the_previous_one(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    old_token = await student_with_reset_link(client, outbox)
    await age_tokens(db, timedelta(seconds=61))
    await forgot(client)
    new_token = reset_token_from(outbox.messages[-1])

    assert (await check(client, old_token)).status_code == 400
    assert (await check(client, new_token)).status_code == 204


async def test_repeat_request_within_60_seconds_sends_nothing_but_looks_the_same(
    client: AsyncClient, outbox: Outbox
) -> None:
    token = await student_with_reset_link(client, outbox)
    sent = len(outbox.messages)

    response = await forgot(client)

    assert (response.status_code, response.json()) == (202, SENT)
    assert len(outbox.messages) == sent
    assert (await check(client, token)).status_code == 204


async def test_weak_password_is_refused_and_the_link_still_works(
    client: AsyncClient, outbox: Outbox
) -> None:
    token = await student_with_reset_link(client, outbox)

    response = await reset(client, token, "abcdefgh")

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "password"]
    assert (await check(client, token)).status_code == 204


async def test_other_sessions_are_signed_out(client: AsyncClient, outbox: Outbox) -> None:
    await sign_up(client)
    old_refresh = (await log_in(client, remember_me=True)).cookies["refresh_token"]
    await forgot(client)

    await reset(client, reset_token_from(outbox.messages[-1]))

    assert (await refresh(client, old_refresh)).status_code == 401


async def test_reset_clears_a_login_lockout(client: AsyncClient, outbox: Outbox) -> None:
    token = await student_with_reset_link(client, outbox)
    for _ in range(10):
        await log_in(client, password="wrong1234")
    assert (await log_in(client, password=VALID_PASSWORD)).status_code == 429

    await reset(client, token)
    client.cookies.clear()

    assert (await log_in(client, password=NEW_PASSWORD)).status_code == 200


async def test_verification_link_cannot_be_used_to_reset(
    client: AsyncClient, outbox: Outbox
) -> None:
    await sign_up(client)

    assert (await check(client, token_from(outbox.messages[0]))).status_code == 400


async def test_only_the_token_hash_is_stored(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    token = await student_with_reset_link(client, outbox)

    record = await db.scalar(select(EmailToken).where(EmailToken.purpose == "reset"))
    assert record.token_hash == hash_token(token)
    assert record.token_hash != token


async def test_google_only_account_can_set_a_password(
    client: AsyncClient, db: AsyncSession, outbox: Outbox
) -> None:
    db.add(User(email="google@dal.ca", password_hash=None, google_sub="google-123"))
    await db.commit()
    await forgot(client, "google@dal.ca")

    assert (await reset(client, reset_token_from(outbox.messages[-1]))).status_code == 200
    client.cookies.clear()
    assert (await log_in(client, "google@dal.ca", NEW_PASSWORD)).status_code == 200
