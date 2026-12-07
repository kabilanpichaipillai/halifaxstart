"""#177: bad input that has a deliberate fallback instead of an error. A wrong password, a broken
token or cookie, an unreadable address or a student who hasn't finished onboarding each give one
quiet "no" (False, None or nothing), never a 500."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.jwt_tokens import (
    ACCESS_TOKEN_TYPE,
    JWT_ALGORITHM,
    create_access_token,
    decode_token,
)
from app.core.passwords import hash_password, verify_password
from app.models import User
from app.services import google_auth as google_service
from app.services.knowledge import load_knowledge
from app.services.student_address import decrypt_address, encrypt_address

HOME = "6299 South St, Halifax"


def test_the_right_password_matches() -> None:
    assert verify_password("hunter22", hash_password("hunter22"))


@pytest.mark.parametrize("stored", [hash_password("hunter22"), "not-an-argon2-hash"])
def test_a_wrong_password_or_a_broken_hash_does_not_match(stored: str) -> None:
    assert verify_password("wrong-one1", stored) is False


def signed(payload: dict[str, object], key: str | None = None) -> str:
    return jwt.encode(payload, key or get_settings().secret_key, algorithm=JWT_ALGORITHM)


def expires_in(lifetime: timedelta) -> datetime:
    return datetime.now(UTC) + lifetime


def test_a_valid_access_token_gives_its_user() -> None:
    assert decode_token(create_access_token(7), ACCESS_TOKEN_TYPE) == 7


@pytest.mark.parametrize(
    "token",
    [
        "not-a-jwt",
        signed({"sub": "7", "type": ACCESS_TOKEN_TYPE}, key="another-key-" + "x" * 32),
        signed({"sub": "7", "type": "refresh"}),
        signed({"sub": "7", "type": ACCESS_TOKEN_TYPE, "exp": expires_in(-timedelta(minutes=1))}),
        signed({"type": ACCESS_TOKEN_TYPE}),
        signed({"sub": "seven", "type": ACCESS_TOKEN_TYPE}),
    ],
    ids=["garbage", "other-key", "wrong-type", "expired", "no-subject", "subject-not-a-number"],
)
def test_a_bad_access_token_gives_no_user(token: str) -> None:
    assert decode_token(token, ACCESS_TOKEN_TYPE) is None


def test_a_google_flow_survives_its_cookie() -> None:
    flow = google_service.new_flow(remember_me=True, origin="signup")
    assert google_service.decode_flow(google_service.encode_flow(flow)) == flow


@pytest.mark.parametrize(
    "cookie",
    [
        None,
        "",
        "not-a-jwt",
        signed({"type": "access", "state": "s", "nonce": "n", "cv": "v", "rm": False}),
        signed({"type": google_service.FLOW_TOKEN_TYPE, "state": "s"}),
    ],
    ids=["missing", "empty", "garbage", "wrong-type", "missing-claims"],
)
def test_a_missing_or_broken_google_flow_cookie_gives_no_flow(cookie: str | None) -> None:
    assert google_service.decode_flow(cookie) is None


@pytest.mark.parametrize(
    ("client_id", "client_secret", "enabled"),
    [("id", "secret", True), (None, "secret", False), ("id", None, False)],
)
def test_google_sign_in_is_enabled_only_with_both_credentials(
    monkeypatch: pytest.MonkeyPatch, client_id: str | None, client_secret: str | None, enabled: bool
) -> None:
    monkeypatch.setattr(get_settings(), "google_client_id", client_id)
    monkeypatch.setattr(get_settings(), "google_client_secret", client_secret)
    assert google_service.is_enabled() is enabled


def test_an_address_reads_back_with_the_same_key() -> None:
    assert decrypt_address(encrypt_address(HOME, "key-one"), "key-one") == HOME


@pytest.mark.parametrize(
    "stored",
    [None, "", "not-fernet", encrypt_address(HOME, "key-one")],
    ids=["none", "empty", "garbage", "other-key"],
)
def test_an_unreadable_address_counts_as_no_address(stored: str | None) -> None:
    assert decrypt_address(stored, "key-two") is None


async def test_before_onboarding_the_assistant_knows_no_tasks(db: AsyncSession) -> None:
    student = User(email="student@dal.ca", password_hash="x")
    db.add(student)
    await db.flush()

    assert await load_knowledge(db, student) == []
