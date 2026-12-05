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


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


# 32 random bytes = 256 bits: unguessable, and 43 characters once URL-safe encoded.
URL_TOKEN_BYTES = 32


def generate_url_token() -> str:
    """Random token for emailed links and one-time values (256 bits, URL-safe)."""
    return secrets.token_urlsafe(URL_TOKEN_BYTES)


def hash_token(token: str) -> str:
    """SHA-256 hex digest; only this is stored, so a database leak gives no working links."""
    return hashlib.sha256(token.encode()).hexdigest()


def new_token() -> tuple[str, str]:
    """(raw, hash): a new link token to send, and the hash to store."""
    token = generate_url_token()
    return token, hash_token(token)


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
    try:
        payload = jwt.decode(token, get_settings().secret_key, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != expected_type:
            return None
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
