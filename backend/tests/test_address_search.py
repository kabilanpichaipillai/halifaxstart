"""#15 address suggestions: the Photon (OpenStreetMap) client behind
GET /api/v1/profile/address/suggestions. An httpx.MockTransport stands in for Photon."""

from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.services.address_search import (
    AddressSearchUnavailable,
    NoAddressSearch,
    PhotonAddressSearch,
    build_address_search,
)

BASE_URL = "https://photon.example"


def feature(**properties: Any) -> dict[str, Any]:
    return {"type": "Feature", "properties": {"countrycode": "CA", **properties}}


HOUSE = feature(
    housenumber="1234",
    street="Barrington Street",
    city="Halifax",
    state="Nova Scotia",
    postcode="B3J 1Y9",
    name="Some Building",
)


def photon(features: list[dict[str, Any]], seen: list[httpx.Request] | None = None):
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return httpx.Response(200, json={"type": "FeatureCollection", "features": features})

    return PhotonAddressSearch(BASE_URL, timeout_seconds=1, transport=httpx.MockTransport(handler))


async def test_a_house_reads_as_a_postal_address() -> None:
    assert await photon([HOUSE]).suggest("1234 Barr") == [
        "1234 Barrington Street, Halifax, NS B3J 1Y9"
    ]


async def test_a_street_without_a_number() -> None:
    street = feature(street="Spring Garden Road", city="Halifax", state="Nova Scotia")

    assert await photon([street]).suggest("spring") == ["Spring Garden Road, Halifax, NS"]


async def test_a_named_place_without_a_street_uses_its_name() -> None:
    park = feature(name="Halifax Public Gardens", city="Halifax", state="Nova Scotia")

    assert await photon([park]).suggest("public gar") == ["Halifax Public Gardens, Halifax, NS"]


async def test_the_district_stands_in_for_a_missing_city() -> None:
    house = feature(housenumber="5", street="Main St", district="Dartmouth", state="Nova Scotia")

    assert await photon([house]).suggest("5 main") == ["5 Main St, Dartmouth, NS"]


async def test_places_outside_canada_are_left_out() -> None:
    boston = {**HOUSE, "properties": {**HOUSE["properties"], "countrycode": "US"}}

    assert await photon([boston]).suggest("1234 Barr") == []


async def test_repeats_are_dropped_and_at_most_five_come_back() -> None:
    houses = [HOUSE, HOUSE] + [
        feature(housenumber=str(n), street="Quinpool Rd", city="Halifax") for n in range(10)
    ]

    found = await photon(houses).suggest("quinpool")

    assert len(found) == 5
    assert found[0] == "1234 Barrington Street, Halifax, NS B3J 1Y9"
    assert len(set(found)) == 5


async def test_the_search_asks_for_english_results_near_halifax() -> None:
    seen: list[httpx.Request] = []

    await photon([HOUSE], seen).suggest("1234 Barr")

    request = seen[0]
    assert str(request.url).startswith(f"{BASE_URL}/api?")
    assert request.url.params["q"] == "1234 Barr"
    assert request.url.params["lang"] == "en"
    # A box around Halifax Regional Municipality, so suggestions stay local.
    west, south, east, north = map(float, request.url.params["bbox"].split(","))
    assert west < -63.57 < east and south < 44.65 < north
    # A generic client name: nothing about the student goes along with the query.
    assert request.headers["user-agent"] == "HfxStart address search"


@pytest.mark.parametrize("status", [429, 500, 503])
async def test_an_error_from_photon_means_unavailable(status: int) -> None:
    search = PhotonAddressSearch(
        BASE_URL,
        timeout_seconds=1,
        transport=httpx.MockTransport(lambda request: httpx.Response(status)),
    )

    with pytest.raises(AddressSearchUnavailable):
        await search.suggest("1234 Barr")


async def test_a_network_failure_means_unavailable() -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("slow", request=request)

    search = PhotonAddressSearch(BASE_URL, 1, transport=httpx.MockTransport(fail))

    with pytest.raises(AddressSearchUnavailable):
        await search.suggest("1234 Barr")


async def test_a_reply_that_is_not_json_means_unavailable() -> None:
    search = PhotonAddressSearch(
        BASE_URL,
        1,
        transport=httpx.MockTransport(lambda request: httpx.Response(200, text="<html>")),
    )

    with pytest.raises(AddressSearchUnavailable):
        await search.suggest("1234 Barr")


def test_photon_is_used_when_a_url_is_set() -> None:
    search = build_address_search(Settings(address_search_url=BASE_URL))

    assert isinstance(search, PhotonAddressSearch)


@pytest.mark.parametrize("url", [None, "", "  "])
def test_no_url_means_no_suggestions(url: str | None) -> None:
    assert isinstance(build_address_search(Settings(address_search_url=url)), NoAddressSearch)


async def test_without_a_search_there_are_never_suggestions() -> None:
    assert await NoAddressSearch().suggest("1234 Barr") == []


async def test_a_result_with_no_street_or_name_is_left_out() -> None:
    nameless = feature(city="Halifax", state="Nova Scotia")

    assert await photon([nameless, HOUSE]).suggest("halifax") == [
        "1234 Barrington Street, Halifax, NS B3J 1Y9"
    ]
