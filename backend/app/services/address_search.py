"""#15: address suggestions for the Profile page, from Photon (https://photon.komoot.io), an
OpenStreetMap geocoder built for search-as-you-type. Nominatim's usage policy forbids
autocomplete, so it is not used here.

The browser never calls Photon itself: the API forwards only the typed text, with a generic
client name, so nothing that identifies the student leaves the server. Set ADDRESS_SEARCH_URL
to another Photon instance, or leave it empty to turn suggestions off (students can still save
the address they type)."""

import logging
from collections.abc import Iterator
from itertools import islice
from typing import Any, Protocol

import httpx

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

MAX_SUGGESTIONS = 5
# Photon repeats an address for each building entrance or shop in it, so ask for more than
# we show and drop the repeats.
FETCH_LIMIT = 15
# West, south, east, north around Halifax Regional Municipality.
HALIFAX_BBOX = "-64.2,44.4,-63.0,45.0"
USER_AGENT = "HfxStart address search"
PROVINCE_CODES = {"Nova Scotia": "NS"}


class AddressSearchUnavailable(Exception):
    """The search didn't answer usefully; the message is a short reason for logs."""


class AddressSearch(Protocol):
    async def suggest(self, query: str) -> list[str]: ...


class NoAddressSearch:
    """Suggestions turned off: the student types the whole address."""

    async def suggest(self, query: str) -> list[str]:
        return []


def _label(properties: dict[str, Any]) -> str | None:
    """A postal-style one-liner, e.g. "1234 Barrington Street, Halifax, NS B3J 1Y9"."""
    street, number = properties.get("street"), properties.get("housenumber")
    if street:
        first = f"{number} {street}" if number else street
    else:
        first = properties.get("name")
    if not first:
        return None
    locality = properties.get("city") or properties.get("district")
    state = properties.get("state")
    region = " ".join(
        part for part in (PROVINCE_CODES.get(state, state), properties.get("postcode")) if part
    )
    return ", ".join(part for part in (first, locality, region) if part)


def _canadian_labels(features: list[dict[str, Any]]) -> Iterator[str]:
    """The label of each Canadian result that has one, in Photon's order."""
    for item in features:
        properties = item.get("properties") or {}
        if properties.get("countrycode") == "CA" and (label := _label(properties)):
            yield label


def suggestions_from(features: list[dict[str, Any]]) -> list[str]:
    """Canadian results only, first occurrence of each label, at most MAX_SUGGESTIONS."""
    unique = dict.fromkeys(_canadian_labels(features))  # keeps the first of each, in order
    return list(islice(unique, MAX_SUGGESTIONS))


class PhotonAddressSearch:
    def __init__(
        self,
        base_url: str,
        timeout_seconds: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._url = f"{base_url.rstrip('/')}/api"
        self._timeout = timeout_seconds
        # Tests pass an httpx.MockTransport, so they never reach the network.
        self._transport = transport

    async def suggest(self, query: str) -> list[str]:
        params = {"q": query, "limit": FETCH_LIMIT, "lang": "en", "bbox": HALIFAX_BBOX}
        try:
            async with httpx.AsyncClient(
                transport=self._transport,
                timeout=self._timeout,
                headers={"User-Agent": USER_AGENT},
            ) as client:
                response = await client.get(self._url, params=params)
            response.raise_for_status()
            features = response.json().get("features") or []
        except (httpx.HTTPError, ValueError) as error:
            # The reason only: the query is part of the student's address, so it isn't logged.
            raise AddressSearchUnavailable(type(error).__name__) from error
        return suggestions_from(features)


def build_address_search(settings: Settings) -> AddressSearch:
    url = (settings.address_search_url or "").strip()
    if not url:
        return NoAddressSearch()
    return PhotonAddressSearch(url, settings.address_search_timeout_seconds)


def get_address_search() -> AddressSearch:
    """FastAPI dependency; tests override it with a fake."""
    return build_address_search(get_settings())
