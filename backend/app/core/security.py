"""Password hashing, one-time tokens and JWTs. Nothing here logs secrets."""

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import get_settings

# argon2-cffi defaults to Argon2id with the RFC 9106 low-memory profile.
_password_hasher = PasswordHasher()

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_TYPE = "access"
REFRESH_TOKEN_TYPE = "refresh"


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def generate_url_token() -> str:
    """Random token for emailed links (256 bits, URL-safe)."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """SHA-256 hex digest; only this is stored, so a database leak gives no working links."""
    return hashlib.sha256(token.encode()).hexdigest()


def _create_jwt(user_id: uuid.UUID, token_type: str, lifetime: timedelta) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "type": token_type,
        "iat": now,
        "exp": now + lifetime,
        "jti": uuid.uuid4().hex,
    }
    return jwt.encode(payload, get_settings().secret_key, algorithm=JWT_ALGORITHM)


def create_access_token(user_id: uuid.UUID) -> str:
    return _create_jwt(
        user_id, ACCESS_TOKEN_TYPE, timedelta(minutes=get_settings().access_token_minutes)
    )


def create_refresh_token(user_id: uuid.UUID) -> str:
    return _create_jwt(
        user_id, REFRESH_TOKEN_TYPE, timedelta(days=get_settings().refresh_token_days)
    )


def decode_token(token: str, expected_type: str) -> uuid.UUID | None:
    """Return the user id from a valid, unexpired JWT of the expected type, else None."""
    try:
        payload = jwt.decode(token, get_settings().secret_key, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != expected_type:
            return None
        return uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
