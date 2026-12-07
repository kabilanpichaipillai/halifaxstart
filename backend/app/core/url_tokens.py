"""One-time tokens for emailed links and the hash that is stored. Nothing here logs secrets."""

# Used for verify, reset, invite and unsubscribe links. Split out of core/security.py (#199).

import hashlib
import secrets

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
