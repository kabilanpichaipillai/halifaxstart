from typing import Any

import pytest
from httpx import AsyncClient, Response

from tests.conftest import Outbox
from tests.helpers import log_in, sign_up, token_from, verify

PERSONAL = "/api/v1/checklist/personal-tasks"


async def add(client: AsyncClient, **body: Any) -> dict[str, Any]:
    response = await client.post(PERSONAL, json={"title": "Buy bedding", "due_date": None} | body)
    assert response.status_code == 201
    return response.json()


async def edit(client: AsyncClient, task_id: int, **body: Any) -> Response:
    payload = {"title": "Buy bedding", "due_date": None, "notes": None} | body
    return await client.put(f"{PERSONAL}/{task_id}", json=payload)


async def switch_to_other_student(client: AsyncClient, outbox: Outbox) -> None:
    client.cookies.clear()
    await sign_up(client, email="other@smu.ca")
    await verify(client, token_from(outbox.messages[-1]))
    await log_in(client, email="other@smu.ca")


# --- edit (#21) ---


async def test_edit_changes_title_date_and_notes(signed_in: AsyncClient) -> None:
    task = await add(signed_in, notes="IKEA")

    changes = {"title": "Buy bedding and towels", "due_date": "2026-11-02", "notes": "Walmart"}

    response = await edit(signed_in, task["id"], **changes)

    assert response.status_code == 200
    assert response.json() == {
        "id": task["id"],
        "title": "Buy bedding and towels",
        "due_date": "2026-11-02",
        "notes": "Walmart",
        "status": "not_started",
    }
    assert (await signed_in.get(f"{PERSONAL}/{task['id']}")).json() == response.json()


async def test_edit_keeps_the_status(signed_in: AsyncClient) -> None:
    task = await add(signed_in)
    await signed_in.patch(f"{PERSONAL}/{task['id']}", json={"status": "done"})

    response = await edit(signed_in, task["id"], title="Renamed")

    assert response.json()["status"] == "done"


async def test_edit_can_clear_the_due_date_and_notes(signed_in: AsyncClient) -> None:
    task = await add(signed_in, due_date="2026-11-01", notes="IKEA")

    body = (await edit(signed_in, task["id"], due_date=None, notes=None)).json()

    assert (body["due_date"], body["notes"]) == (None, None)


@pytest.mark.parametrize(
    "body",
    [
        {"title": ""},
        {"title": "   "},
        {"title": "x" * 256},
        {"notes": "x" * 1001},
        {"due_date": "02/11/2026"},
    ],
)
async def test_invalid_edit_is_refused(signed_in: AsyncClient, body: dict[str, Any]) -> None:
    task = await add(signed_in)

    assert (await edit(signed_in, task["id"], **body)).status_code == 422


async def test_edit_limits_are_inclusive(signed_in: AsyncClient) -> None:
    task = await add(signed_in)

    response = await edit(signed_in, task["id"], title="x" * 255, notes="y" * 1000)

    assert response.status_code == 200


async def test_editing_a_missing_task_is_not_found(signed_in: AsyncClient) -> None:
    assert (await edit(signed_in, 99_999)).status_code == 404


async def test_another_students_task_cannot_be_edited(
    signed_in: AsyncClient, outbox: Outbox
) -> None:
    task = await add(signed_in)
    await switch_to_other_student(signed_in, outbox)

    assert (await edit(signed_in, task["id"], title="Mine now")).status_code == 404


# --- delete (#21) ---


async def test_delete_removes_the_task_for_good(signed_in: AsyncClient) -> None:
    task = await add(signed_in)

    response = await signed_in.delete(f"{PERSONAL}/{task['id']}")

    assert response.status_code == 204
    assert (await signed_in.get(f"{PERSONAL}/{task['id']}")).status_code == 404
    assert (await signed_in.delete(f"{PERSONAL}/{task['id']}")).status_code == 404


async def test_another_students_task_cannot_be_deleted(
    signed_in: AsyncClient, outbox: Outbox
) -> None:
    task = await add(signed_in)
    await switch_to_other_student(signed_in, outbox)

    assert (await signed_in.delete(f"{PERSONAL}/{task['id']}")).status_code == 404


async def test_edit_and_delete_need_sign_in(client: AsyncClient) -> None:
    assert (await edit(client, 1)).status_code == 401
    assert (await client.delete(f"{PERSONAL}/1")).status_code == 401
