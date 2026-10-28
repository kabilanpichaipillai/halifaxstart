import pytest
from httpx import AsyncClient, Response

from tests.helpers import log_in, me, sign_up

ME = "/api/v1/auth/me"


async def set_name(client: AsyncClient, display_name: object) -> Response:
    return await client.patch(ME, json={"display_name": display_name})


async def test_display_name_is_saved(signed_in: AsyncClient) -> None:
    response = await set_name(signed_in, "Daryl")

    assert response.status_code == 200
    assert response.json()["display_name"] == "Daryl"
    assert (await me(signed_in)).json()["display_name"] == "Daryl"


async def test_new_student_has_no_display_name(signed_in: AsyncClient) -> None:
    assert (await me(signed_in)).json()["display_name"] is None


async def test_display_name_is_trimmed(signed_in: AsyncClient) -> None:
    assert (await set_name(signed_in, "  Daryl  ")).json()["display_name"] == "Daryl"


@pytest.mark.parametrize("cleared", [None, "", "   "])
async def test_display_name_can_be_cleared(signed_in: AsyncClient, cleared: object) -> None:
    await set_name(signed_in, "Daryl")

    assert (await set_name(signed_in, cleared)).json()["display_name"] is None


async def test_display_name_limit_is_100_characters(signed_in: AsyncClient) -> None:
    assert (await set_name(signed_in, "x" * 100)).status_code == 200
    assert (await set_name(signed_in, "x" * 101)).status_code == 422


async def test_email_cannot_be_changed_here(signed_in: AsyncClient) -> None:
    # #14: email is read-only on the Profile page.
    response = await signed_in.patch(ME, json={"display_name": "Daryl", "email": "new@dal.ca"})

    assert response.status_code == 422
    assert (await me(signed_in)).json()["email"] == "student@dal.ca"


async def test_log_in_returns_the_display_name(signed_in: AsyncClient) -> None:
    await set_name(signed_in, "Daryl")

    assert (await log_in(signed_in)).json()["display_name"] == "Daryl"


async def test_unverified_student_cannot_set_a_display_name(client: AsyncClient) -> None:
    await sign_up(client)

    assert (await set_name(client, "Daryl")).status_code == 403


async def test_signed_out_cannot_set_a_display_name(client: AsyncClient) -> None:
    assert (await set_name(client, "Daryl")).status_code == 401
