"""#177: adding and editing a personal task (#21) take the same three fields with the same limits,
so one schema serves both instead of an edit schema that only inherited the add one."""

import pytest
from pydantic import ValidationError

from app.schemas.checklist import PersonalTaskIn


def test_the_title_is_trimmed_and_the_rest_is_optional() -> None:
    task = PersonalTaskIn(title="  Buy a winter coat ")

    assert (task.title, task.due_date, task.notes) == ("Buy a winter coat", None, None)


@pytest.mark.parametrize(
    "body",
    [
        {"title": "   "},
        {"title": "x" * 256},
        {"title": "Coat", "notes": "y" * 1001},
        {"title": "Coat", "status": "done"},
    ],
)
def test_a_blank_or_long_title_long_notes_or_another_field_is_refused(body: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        PersonalTaskIn.model_validate(body)


def test_the_limits_are_inclusive() -> None:
    task = PersonalTaskIn(title="x" * 255, notes="y" * 1000)

    assert (len(task.title), len(task.notes or "")) == (255, 1000)
