from datetime import date, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import School
from app.services.onboarding import add_years, is_arrival_in_range, today_in_halifax
from tests.helpers import sign_up


@pytest.fixture
async def schools(db: AsyncSession) -> dict[str, School]:
    rows = {
        "DAL": School(short_name="DAL", name="Dalhousie University"),
        "SMU": School(short_name="SMU", name="Saint Mary's University"),
        "OLD": School(short_name="OLD", name="Closed College", is_active=False),
    }
    db.add_all(rows.values())
    await db.commit()
    return rows


async def save(client: AsyncClient, answers: dict, current_step: str = "program"):
    return await client.patch(
        "/api/v1/onboarding", json={"answers": answers, "current_step": current_step}
    )


async def answer_everything(client: AsyncClient, school_id: int) -> None:
    await save(client, {"school_id": school_id}, "program")
    await save(client, {"program": None}, "arrival")
    await save(client, {"arrival_date": today_in_halifax().isoformat()}, "country")
    await save(client, {"home_country": "IN"}, "international")
    await save(client, {"is_international": True}, "international")


# --- schools ---


async def test_schools_lists_active_schools_in_order(
    client: AsyncClient, schools: dict[str, School]
) -> None:
    response = await client.get("/api/v1/schools")

    assert response.status_code == 200
    assert response.json() == [
        {"id": schools["DAL"].id, "short_name": "DAL", "name": "Dalhousie University"},
        {"id": schools["SMU"].id, "short_name": "SMU", "name": "Saint Mary's University"},
    ]


# --- sign-in ---


@pytest.mark.parametrize(
    ("method", "path"),
    [("GET", "/api/v1/onboarding"), ("POST", "/api/v1/onboarding/complete")],
)
async def test_onboarding_needs_sign_in(client: AsyncClient, method: str, path: str) -> None:
    response = await client.request(method, path)

    assert response.status_code == 401


async def test_saving_needs_sign_in(client: AsyncClient) -> None:
    response = await save(client, {"program": "CS"})

    assert response.status_code == 401


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/v1/onboarding"),
        ("PATCH", "/api/v1/onboarding"),
        ("POST", "/api/v1/onboarding/complete"),
    ],
)
async def test_onboarding_waits_for_the_activation_link(
    client: AsyncClient, method: str, path: str
) -> None:
    # Signed up (and so signed in) but the link in the email hasn't been opened yet.
    assert (await sign_up(client)).status_code == 201
    body = {"answers": {"program": "CS"}, "current_step": "program"} if method == "PATCH" else None

    response = await client.request(method, path, json=body)

    assert response.status_code == 403
    assert response.json()["detail"] == "Verify your email to continue"


# --- reading and saving ---


async def test_new_student_starts_on_the_first_question(signed_in: AsyncClient) -> None:
    response = await signed_in.get("/api/v1/onboarding")

    assert response.status_code == 200
    assert response.json() == {
        "answers": {
            "school_id": None,
            "program": None,
            "arrival_date": None,
            "home_country": None,
            "is_international": None,
        },
        "current_step": "school",
        "completed": False,
    }


async def test_answers_are_saved_per_screen_and_resume(
    signed_in: AsyncClient, schools: dict[str, School]
) -> None:
    await save(signed_in, {"school_id": schools["DAL"].id}, "program")
    response = await save(signed_in, {"program": "  Computer Science "}, "arrival")

    assert response.status_code == 200
    state = (await signed_in.get("/api/v1/onboarding")).json()
    assert state["current_step"] == "arrival"
    assert state["answers"]["school_id"] == schools["DAL"].id
    assert state["answers"]["program"] == "Computer Science"
    assert state["completed"] is False


@pytest.mark.parametrize("program", [None, "", "   "])
async def test_skipping_program_clears_it(signed_in: AsyncClient, program: str | None) -> None:
    await save(signed_in, {"program": "Biology"})

    response = await save(signed_in, {"program": program}, "arrival")

    assert response.json()["answers"]["program"] is None


async def test_home_country_is_stored_uppercase(signed_in: AsyncClient) -> None:
    response = await save(signed_in, {"home_country": "in"}, "international")

    assert response.json()["answers"]["home_country"] == "IN"


# --- refusals (422) ---


@pytest.mark.parametrize(
    "answers",
    [
        {"school_id": 999},
        {"home_country": "XX"},
        {"school_id": None},
        {"is_international": None},
        {"program": "x" * 256},
        {"arrival_date": "24/08/2026"},
        {"favourite_colour": "blue"},
    ],
)
async def test_invalid_answers_are_refused(
    signed_in: AsyncClient, schools: dict[str, School], answers: dict
) -> None:
    response = await save(signed_in, answers)

    assert response.status_code == 422


async def test_inactive_school_is_refused(
    signed_in: AsyncClient, schools: dict[str, School]
) -> None:
    response = await save(signed_in, {"school_id": schools["OLD"].id})

    assert response.status_code == 422


async def test_unknown_step_is_refused(signed_in: AsyncClient) -> None:
    response = await save(signed_in, {"program": "CS"}, current_step="checklist")

    assert response.status_code == 422


@pytest.mark.parametrize("years", [1, -1])
async def test_arrival_more_than_a_year_away_is_refused(signed_in: AsyncClient, years: int) -> None:
    arrival = add_years(today_in_halifax(), years)

    response = await save(signed_in, {"arrival_date": arrival.isoformat()}, "country")

    assert response.status_code == 422


async def test_future_arrival_is_accepted(signed_in: AsyncClient) -> None:
    arrival = today_in_halifax() + timedelta(days=60)

    response = await save(signed_in, {"arrival_date": arrival.isoformat()}, "country")

    assert response.status_code == 200
    assert response.json()["answers"]["arrival_date"] == arrival.isoformat()


def test_arrival_range_bounds_are_exclusive() -> None:
    today = date(2026, 10, 21)

    assert is_arrival_in_range(date(2027, 10, 20), today)
    assert not is_arrival_in_range(date(2027, 10, 21), today)
    assert is_arrival_in_range(date(2025, 10, 22), today)
    assert not is_arrival_in_range(date(2025, 10, 21), today)


@pytest.mark.parametrize(
    ("day", "years", "expected"),
    [
        (date(2028, 2, 29), 1, date(2029, 2, 28)),
        (date(2028, 2, 29), -1, date(2027, 2, 28)),
        (date(2028, 2, 29), 4, date(2032, 2, 29)),
        (date(2027, 2, 28), 1, date(2028, 2, 28)),
        (date(2026, 12, 31), 1, date(2027, 12, 31)),
    ],
    ids=["leap-day-forward", "leap-day-back", "leap-to-leap", "28-feb", "ordinary"],
)
def test_add_years_keeps_the_day_or_falls_back_to_28_february(
    day: date, years: int, expected: date
) -> None:
    assert add_years(day, years) == expected


# --- completing ---


async def test_complete_needs_every_required_answer(
    signed_in: AsyncClient, schools: dict[str, School]
) -> None:
    await save(signed_in, {"school_id": schools["DAL"].id})

    response = await signed_in.post("/api/v1/onboarding/complete")

    assert response.status_code == 422
    assert "arrival_date" in response.json()["detail"]


async def test_complete_with_nothing_saved_is_refused(signed_in: AsyncClient) -> None:
    response = await signed_in.post("/api/v1/onboarding/complete")

    assert response.status_code == 422


async def test_complete_marks_onboarding_finished(
    signed_in: AsyncClient, schools: dict[str, School]
) -> None:
    await answer_everything(signed_in, schools["SMU"].id)

    response = await signed_in.post("/api/v1/onboarding/complete")

    assert response.status_code == 200
    body = response.json()
    assert body["completed"] is True
    assert body["answers"]["program"] is None  # optional, skipped
    assert (await signed_in.get("/api/v1/onboarding")).json()["completed"] is True


async def test_redoing_answers_keeps_onboarding_completed(
    signed_in: AsyncClient, schools: dict[str, School]
) -> None:
    await answer_everything(signed_in, schools["SMU"].id)
    await signed_in.post("/api/v1/onboarding/complete")

    response = await save(signed_in, {"school_id": schools["DAL"].id}, "program")

    assert response.json()["completed"] is True
    assert response.json()["answers"]["school_id"] == schools["DAL"].id
