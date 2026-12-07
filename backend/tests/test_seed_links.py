"""#108: the seeded guides point students at real official pages, never placeholders."""

from collections.abc import Iterator
from typing import Any
from urllib.parse import urlparse

from app.seed.loader import read_seed

PLACEHOLDER_HOSTS = {"example.org", "example.com", "example.ca", "example.net"}


def urls_in(value: Any) -> Iterator[str]:
    """Every `url` value in a seed file, at any depth (sources, pause links, step links)."""
    if isinstance(value, dict):
        for key, item in value.items():
            if key == "url" and isinstance(item, str):
                yield item
            else:
                yield from urls_in(item)
    elif isinstance(value, list):
        for item in value:
            yield from urls_in(item)


def test_guide_links_are_https_and_not_placeholders() -> None:
    urls = list(urls_in(read_seed("guides.json")))

    assert urls
    assert all(url.startswith("https://") for url in urls)
    assert not {urlparse(url).hostname.removeprefix("www.") for url in urls} & PLACEHOLDER_HOSTS


def test_sin_guide_sources_are_service_canada_and_ircc() -> None:
    sin = next(guide for guide in read_seed("guides.json") if guide["slug"] == "sin")

    hosts = {urlparse(step["source"]["url"]).hostname for step in sin["steps"]}

    assert hosts == {"www.canada.ca"}
