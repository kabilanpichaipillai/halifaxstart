"""#177: every cookie we set (session, refresh, Google sign-in flow) gets the same flags from one
place: HttpOnly, SameSite=Lax, and Secure when the site runs on https."""

import pytest

from app.api.session_cookies import cookie_flags
from app.core.config import get_settings


@pytest.mark.parametrize("secure", [True, False])
def test_every_cookie_is_http_only_lax_and_secure_as_configured(
    monkeypatch: pytest.MonkeyPatch, secure: bool
) -> None:
    monkeypatch.setattr(get_settings(), "cookie_secure", secure)

    assert cookie_flags() == {"httponly": True, "secure": secure, "samesite": "lax"}
