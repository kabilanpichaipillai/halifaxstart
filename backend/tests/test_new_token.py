"""#176: every link token (email links, refresh tokens, organisation invites) is made the same
way: a random raw token to send, and only its hash to store."""

from app.core.url_tokens import hash_token, new_token


def test_the_stored_hash_belongs_to_the_raw_token() -> None:
    token, token_hash = new_token()

    assert token_hash == hash_token(token)
    assert token_hash != token


def test_each_token_is_new() -> None:
    assert new_token()[0] != new_token()[0]
