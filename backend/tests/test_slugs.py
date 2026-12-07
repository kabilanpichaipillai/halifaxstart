"""#202: the one slug helper behind admin-created tasks, places and emergency contacts."""

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place
from app.services.slugs import SLUG_MAX, SUFFIX_ROOM, free_slug, slugify, unique_slug


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Open a bank account", "open-a-bank-account"),
        ("  SMU -- Campus Security!  ", "smu-campus-security"),
        ("Café & co.", "caf-co"),
    ],
)
def test_slugify_keeps_lower_case_letters_and_numbers(text: str, expected: str) -> None:
    assert slugify(text) == expected


@pytest.mark.parametrize("text", ["", "!!! ???"])
def test_slugify_falls_back_when_nothing_is_left(text: str) -> None:
    assert slugify(text, fallback="place") == "place"
    assert slugify(text) == ""


def test_slugify_leaves_room_for_a_number_and_no_trailing_dash() -> None:
    slug = slugify("a" * (SLUG_MAX - SUFFIX_ROOM - 1) + " b")

    assert len(slug) <= SLUG_MAX - SUFFIX_ROOM
    assert not slug.endswith("-")


def place(slug: str) -> Place:
    return Place(slug=slug, name=slug, type="clinic", address="1 Test St", is_active=True)


async def test_a_free_slug_is_kept(db: AsyncSession) -> None:
    assert await free_slug(db, Place.slug, "service-canada") == "service-canada"


async def test_a_taken_slug_gets_the_next_free_number(db: AsyncSession) -> None:
    db.add_all([place("service-canada"), place("service-canada-2")])
    await db.commit()

    assert await free_slug(db, Place.slug, "service-canada") == "service-canada-3"


async def test_a_longer_slug_sharing_the_start_does_not_count_as_taken(db: AsyncSession) -> None:
    db.add(place("service-canada-halifax"))
    await db.commit()

    assert await free_slug(db, Place.slug, "service-canada") == "service-canada"


async def test_unique_slug_makes_a_free_slug_from_the_text(db: AsyncSession) -> None:
    db.add(place("service-canada"))
    await db.commit()

    assert await unique_slug(db, Place.slug, "Service Canada") == "service-canada-2"


async def test_unique_slug_uses_the_fallback_when_the_text_has_no_letters(db: AsyncSession) -> None:
    assert await unique_slug(db, Place.slug, "!!!", fallback="place") == "place"


async def test_unique_slug_is_none_without_letters_or_a_fallback(db: AsyncSession) -> None:
    assert await unique_slug(db, Place.slug, "!!!") is None
