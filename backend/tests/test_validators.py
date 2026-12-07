"""#176: the field rules several admin forms share (consulates, places, emergency numbers), each
written once as a type instead of a validator copied into every schema."""

import pytest
from pydantic import TypeAdapter, ValidationError

from app.schemas.validators import DialablePhone, HttpsUrl

phone = TypeAdapter(DialablePhone)
website = TypeAdapter(HttpsUrl)


@pytest.mark.parametrize(
    ("typed", "saved"),
    [("911", "911"), ("+1 (902) 494-2171", "+1 (902) 494-2171"), ("  811 ", "811")],
)
def test_a_dialable_number_is_kept_trimmed(typed: str, saved: str) -> None:
    assert phone.validate_python(typed) == saved


@pytest.mark.parametrize("typed", ["12", "phone 911", "902-494-2171 ext", "", "+"])
def test_anything_else_is_refused_with_one_message(typed: str) -> None:
    with pytest.raises(ValidationError, match="Enter a phone number of at least 3 digits"):
        phone.validate_python(typed)


def test_a_website_must_be_https() -> None:
    assert website.validate_python("https://www.canada.ca/sin") == "https://www.canada.ca/sin"
    for url in ("http://www.canada.ca", "www.canada.ca", "https://nodot"):
        with pytest.raises(ValidationError, match="Website must start with https://"):
            website.validate_python(url)
