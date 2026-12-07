"""Password hashing (Argon2id). Nothing here logs secrets."""

# Split out of core/security.py (#199) with the URL tokens (core/url_tokens.py) and the JWTs
# (core/jwt_tokens.py): the three change for different reasons and share nothing.

from contextlib import suppress

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

# argon2-cffi defaults to Argon2id with the RFC 9106 low-memory profile.
_password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    # A wrong password and a broken hash are both just "no match": one generic error (§8).
    with suppress(VerificationError, InvalidHashError):
        return _password_hasher.verify(password_hash, password)
    return False
