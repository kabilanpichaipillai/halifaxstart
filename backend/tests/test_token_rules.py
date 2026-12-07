"""#176: when an email link (verification, password reset) or an organisation invite can still be
used. The rules live on the models; the services only ask them."""

from datetime import datetime, timedelta

import pytest

from app.models import EmailToken
from app.models.organisations import OrganisationInvite

NOW = datetime(2026, 11, 24, 12, 0, 0)
SECOND = timedelta(seconds=1)


@pytest.mark.parametrize(
    ("expires_at", "usable"),
    [(NOW + SECOND, True), (NOW, False), (NOW - SECOND, False)],
    ids=["expires-in-a-second", "expires-now", "expired-a-second-ago"],
)
def test_an_unused_email_link_works_only_before_it_expires(
    expires_at: datetime, usable: bool
) -> None:
    token = EmailToken(expires_at=expires_at, used_at=None)

    assert token.is_usable(NOW) is usable


def test_an_email_link_works_only_once() -> None:
    token = EmailToken(expires_at=NOW + timedelta(hours=1), used_at=NOW - SECOND)

    assert token.is_usable(NOW) is False


@pytest.mark.parametrize(
    ("expires_at", "usable"),
    [(NOW + SECOND, True), (NOW, False), (NOW - SECOND, False)],
    ids=["expires-in-a-second", "expires-now", "expired-a-second-ago"],
)
def test_an_unaccepted_invite_works_only_before_it_expires(
    expires_at: datetime, usable: bool
) -> None:
    invite = OrganisationInvite(expires_at=expires_at, accepted_at=None)

    assert invite.is_usable(NOW) is usable


def test_an_accepted_invite_cannot_be_used_again() -> None:
    invite = OrganisationInvite(expires_at=NOW + timedelta(days=7), accepted_at=NOW - SECOND)

    assert invite.is_usable(NOW) is False
