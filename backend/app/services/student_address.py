"""#15: the student's optional address. It is encrypted at rest (Fernet: AES-128-CBC with an
HMAC), read back only for its owner (the Profile page and the start of their visit pack's
directions), and never a prerequisite for anything.

The key is derived from SECRET_KEY, so there is no second secret to manage. If SECRET_KEY changes,
old addresses can't be read; they then count as "no address" and the student adds it again."""

import base64
from contextlib import suppress

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import StudentProfile, User
from app.services.assistant import contains_sin

# Changing this makes every stored address unreadable, like a SECRET_KEY change.
KEY_PURPOSE = b"hfxstart student address v1"
# Fernet takes a 32-byte key (16 for the HMAC, 16 for AES-128).
FERNET_KEY_BYTES = 32


class ProfileNotStarted(LookupError):
    """No student profile yet (409): onboarding creates it."""


class AddressRefused(ValueError):
    """The address can't be saved as typed (422); the message says why."""


def _fernet(secret: str | None) -> Fernet:
    hkdf = HKDF(algorithm=hashes.SHA256(), length=FERNET_KEY_BYTES, salt=None, info=KEY_PURPOSE)
    key = hkdf.derive((secret or get_settings().secret_key).encode())
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_address(address: str, secret: str | None = None) -> str:
    return _fernet(secret).encrypt(address.encode()).decode()


def decrypt_address(stored: str | None, secret: str | None = None) -> str | None:
    if not stored:
        return None
    # Unreadable (SECRET_KEY changed, or tampered with) counts as no address; see the docstring.
    with suppress(InvalidToken):
        return _fernet(secret).decrypt(stored.encode()).decode()
    return None


def refuse_sin(text: str) -> None:
    """CLAUDE.md §8: a SIN is never stored, nor sent on to the address search."""
    if contains_sin(text):
        raise AddressRefused("Please don't include a Social Insurance Number")


async def _profile(db: AsyncSession, user: User) -> StudentProfile | None:
    return await db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))


async def get_address(db: AsyncSession, user: User) -> str | None:
    profile = await _profile(db, user)
    return decrypt_address(profile.address_encrypted) if profile else None


async def save_address(db: AsyncSession, user: User, address: str) -> str:
    refuse_sin(address)
    profile = await _profile(db, user)
    if profile is None:
        raise ProfileNotStarted
    profile.address_encrypted = encrypt_address(address)
    await db.commit()
    return address


async def clear_address(db: AsyncSession, user: User) -> None:
    profile = await _profile(db, user)
    if profile is not None and profile.address_encrypted is not None:
        profile.address_encrypted = None
        await db.commit()
