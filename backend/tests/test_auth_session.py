from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.url_tokens import hash_token
from app.models import RefreshToken
from tests.helpers import close_browser, log_in, me, refresh, set_cookie_header, sign_up

SESSION_EXPIRED = "Session expired, please log in again"


async def signed_in(client: AsyncClient, remember_me: bool = False) -> str:
    """Register, then log in fresh; returns the refresh token cookie."""
    await sign_up(client)
    client.cookies.clear()
    response = await log_in(client, remember_me=remember_me)
    assert response.status_code == 200
    return response.cookies["refresh_token"]


async def all_tokens(db: AsyncSession) -> list[RefreshToken]:
    db.expire_all()
    return list((await db.scalars(select(RefreshToken).order_by(RefreshToken.id))).all())


async def test_remember_me_sets_a_30_day_refresh_cookie(client: AsyncClient) -> None:
    await sign_up(client)
    client.cookies.clear()

    response = await log_in(client, remember_me=True)

    cookie = set_cookie_header(response, "refresh_token").lower()
    max_age = int(cookie.split("max-age=")[1].split(";")[0])
    assert 30 * 24 * 3600 - 60 <= max_age <= 30 * 24 * 3600
    assert "httponly" in cookie
    assert "path=/api/v1/auth" in cookie


async def test_without_remember_me_the_cookies_end_with_the_browser(client: AsyncClient) -> None:
    await sign_up(client)
    client.cookies.clear()

    response = await log_in(client, remember_me=False)

    for name in ("refresh_token", "access_token"):
        cookie = set_cookie_header(response, name).lower()
        assert "max-age" not in cookie
        assert "expires" not in cookie
        assert "httponly" in cookie


async def test_with_remember_me_still_signed_in_after_reopening_the_browser(
    client: AsyncClient,
) -> None:
    await signed_in(client, remember_me=True)

    close_browser(client)
    response = await refresh(client)

    assert response.status_code == 200
    assert response.json()["email"] == "student@dal.ca"
    assert (await me(client)).status_code == 200


async def test_without_remember_me_reopening_the_browser_asks_for_log_in(
    client: AsyncClient,
) -> None:
    await signed_in(client, remember_me=False)

    close_browser(client)

    assert (await me(client)).status_code == 401
    assert (await refresh(client)).status_code == 401


async def test_refresh_tokens_are_stored_hashed(client: AsyncClient, db: AsyncSession) -> None:
    token = await signed_in(client)

    stored = (await all_tokens(db))[-1]
    assert stored.token_hash == hash_token(token)
    assert token not in {t.token_hash for t in await all_tokens(db)}


async def test_refresh_replaces_the_old_token(client: AsyncClient, db: AsyncSession) -> None:
    old = await signed_in(client)

    response = await refresh(client)

    assert response.status_code == 200
    assert response.json()["access_token"]
    new = response.cookies["refresh_token"]
    assert new != old
    by_hash = {t.token_hash: t for t in await all_tokens(db)}
    assert by_hash[hash_token(old)].revoked_at is not None
    assert by_hash[hash_token(new)].revoked_at is None
    assert (await refresh(client, new)).status_code == 200


async def test_a_replaced_token_cannot_be_used_again(client: AsyncClient) -> None:
    old = await signed_in(client)
    await refresh(client)

    response = await refresh(client, old)

    assert response.status_code == 401
    assert response.json() == {"detail": SESSION_EXPIRED}
    assert 'refresh_token=""' in set_cookie_header(response, "refresh_token")


async def test_refresh_keeps_remember_me_and_the_original_expiry(
    client: AsyncClient, db: AsyncSession
) -> None:
    await signed_in(client, remember_me=True)
    first = (await all_tokens(db))[-1]

    response = await refresh(client)

    second = (await all_tokens(db))[-1]
    assert second.remember_me is True
    assert second.expires_at == first.expires_at
    assert "max-age" in set_cookie_header(response, "refresh_token").lower()


async def test_expired_refresh_token_is_refused(client: AsyncClient, db: AsyncSession) -> None:
    token = await signed_in(client, remember_me=True)
    for record in await all_tokens(db):
        record.expires_at -= timedelta(days=31)
    await db.commit()

    assert (await refresh(client, token)).status_code == 401


async def test_refresh_without_a_cookie_is_refused(client: AsyncClient) -> None:
    response = await client.post("/api/v1/auth/refresh")

    assert response.status_code == 401
    assert response.json() == {"detail": SESSION_EXPIRED}


async def test_logout_revokes_the_token_and_clears_the_cookies(
    client: AsyncClient, db: AsyncSession
) -> None:
    token = await signed_in(client, remember_me=True)

    response = await client.post("/api/v1/auth/logout")

    assert response.status_code == 204
    assert 'refresh_token=""' in set_cookie_header(response, "refresh_token")
    assert 'access_token=""' in set_cookie_header(response, "access_token")
    stored = {t.token_hash: t for t in await all_tokens(db)}[hash_token(token)]
    assert stored.revoked_at is not None


async def test_after_logout_the_next_visit_asks_for_log_in(client: AsyncClient) -> None:
    token = await signed_in(client, remember_me=True)
    await client.post("/api/v1/auth/logout")

    assert (await me(client)).status_code == 401
    assert (await refresh(client)).status_code == 401
    assert (await refresh(client, token)).status_code == 401


async def test_logout_when_signed_out_succeeds(client: AsyncClient) -> None:
    response = await client.post("/api/v1/auth/logout")

    assert response.status_code == 204


async def test_me_requires_sign_in(client: AsyncClient) -> None:
    response = await me(client)

    assert response.status_code == 401


async def test_me_accepts_the_bearer_access_token(client: AsyncClient) -> None:
    await sign_up(client)
    access_token = (await log_in(client)).json()["access_token"]
    client.cookies.clear()

    response = await client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {access_token}"}
    )

    assert response.status_code == 200
    assert set(response.json()) == {
        "id",
        "email",
        "is_verified",
        "is_admin",
        "display_name",
        "organisation_name",
    }
    assert response.json()["is_admin"] is False


async def test_signup_starts_a_browser_session(client: AsyncClient, db: AsyncSession) -> None:
    response = await sign_up(client)

    assert "max-age" not in set_cookie_header(response, "refresh_token").lower()
    [stored] = await all_tokens(db)
    assert stored.remember_me is False
    assert stored.token_hash == hash_token(response.cookies["refresh_token"])
