# #176: field rules several admin forms share (consulates, places, emergency numbers). Each is a
# type, so a schema declares `phone: DialablePhone` instead of copying a validator.

import re
from typing import Annotated

from pydantic import AfterValidator

# Tap-to-dial numbers: digits with the usual separators, from 3-digit lines (911, 811) up.
PHONE_PATTERN = re.compile(r"\+?[0-9][0-9 ().-]*")
MIN_PHONE_DIGITS = 3
# https only, so a saved link is always safe for the student page to open.
WEBSITE_PATTERN = re.compile(r"https://[^\s/]+\.[^\s]+")


def _dialable(phone: str) -> str:
    phone = phone.strip()
    digits = sum(char.isdigit() for char in phone)
    if not PHONE_PATTERN.fullmatch(phone) or digits < MIN_PHONE_DIGITS:
        raise ValueError("Enter a phone number of at least 3 digits")
    return phone


def _https(url: str) -> str:
    if not WEBSITE_PATTERN.fullmatch(url):
        raise ValueError("Website must start with https://")
    return url


DialablePhone = Annotated[str, AfterValidator(_dialable)]
HttpsUrl = Annotated[str, AfterValidator(_https)]
