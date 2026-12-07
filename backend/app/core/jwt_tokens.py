"""Signed access tokens (JWT, HS256 with SECRET_KEY). Nothing here logs secrets."""

# Split out of core/security.py (#199).

import uuid
from contextlib import suppress
from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import get_settings

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_TYPE = "access"


def _create_jwt(user_id: int, token_type: str, lifetime: timedelta) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "type": token_type,
        "iat": now,
        "exp": now + lifetime,
        "jti": uuid.uuid4().hex,
    }
    return jwt.encode(payload, get_settings().secret_key, algorithm=JWT_ALGORITHM)


def create_access_token(user_id: int) -> str:
    return _create_jwt(
        user_id, ACCESS_TOKEN_TYPE, timedelta(minutes=get_settings().access_token_minutes)
    )


def decode_token(token: str, expected_type: str) -> int | None:
    """Return the user id from a valid, unexpired JWT of the expected type, else None."""
    # A bad, expired or malformed token is no user, which the auth dependencies turn into 401.
    with suppress(jwt.PyJWTError, KeyError, ValueError):
        payload = jwt.decode(token, get_settings().secret_key, algorithms=[JWT_ALGORITHM])
        if payload.get("type") == expected_type:
            return int(payload["sub"])
    return None
