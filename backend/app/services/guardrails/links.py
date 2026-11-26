"""#47 (task #188): no Ask answer carries a web or email address."""

import re

# Only the source chips may link anywhere (our own task and place pages), so answers lose every
# web and email address. [text](url) keeps its text. An address stops before trailing
# punctuation, so "at x.ca." keeps the sentence's full stop.
_MARKDOWN_LINK = re.compile(r"\[([^\]]+)\]\([^)]*\)")
_END = r"[^\s.,;:!?)\]]"
_WEB = rf"\bhttps?://\S*{_END}|\bwww\.\S*{_END}"
_EMAIL = r"\S+@\S+\.[a-z]{2,}\b"
_DOMAIN = rf"\b(?:[a-z0-9-]+\.)+(?:ca|com|org|net|gov|edu|io|info)\b(?:/\S*{_END})?"
_ADDRESS = re.compile(f"{_WEB}|{_EMAIL}|{_DOMAIN}", re.IGNORECASE)
_SPACE_BEFORE_PUNCTUATION = re.compile(r"\s+([.,;:!?])")


def remove_links(text: str) -> str:
    """The text without web or email addresses, with the spacing they leave tidied."""
    text = _ADDRESS.sub("", _MARKDOWN_LINK.sub(r"\1", text))
    return _SPACE_BEFORE_PUNCTUATION.sub(r"\1", " ".join(text.split()))
