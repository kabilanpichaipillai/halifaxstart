"""#15 Profile address shapes (contract at the top of frontend/src/api/httpAddressApi.js)."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

ADDRESS_MIN_LENGTH = 3
ADDRESS_MAX_LENGTH = 255
QUERY_MAX_LENGTH = 100

# Limits are checked after trimming, so "   " is refused and "  12 Main St " saves trimmed.
AddressText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=ADDRESS_MIN_LENGTH, max_length=ADDRESS_MAX_LENGTH
    ),
]
AddressQuery = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=ADDRESS_MIN_LENGTH, max_length=QUERY_MAX_LENGTH
    ),
]


class AddressIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    address: AddressText


class AddressOut(BaseModel):
    """The student's own address, or null when there is none (the default)."""

    address: str | None


class AddressSuggestions(BaseModel):
    """Up to five one-line addresses near Halifax; empty when the search is down or off."""

    suggestions: list[str]
