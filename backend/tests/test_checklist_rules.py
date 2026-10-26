from datetime import date

import pytest

from app.models import School, Task
from app.services.checklist_rules import blocked_by, due_date, is_finished, is_visible

DAL = School(id=1, short_name="DAL", name="Dalhousie University")
SMU = School(id=2, short_name="SMU", name="Saint Mary's University")


def make_task(task_id: int = 1, **fields: object) -> Task:
    defaults: dict[str, object] = {
        "slug": f"task-{task_id}",
        "title": f"Task {task_id}",
        "is_active": True,
        "is_international_only": False,
        "deadline_type": "none",
        "schools": [],
        "prerequisites": [],
    }
    return Task(id=task_id, **(defaults | fields))


# --- #19 visibility ---


@pytest.mark.parametrize("school_id", [DAL.id, SMU.id])
def test_task_for_every_school_is_visible_to_all(school_id: int) -> None:
    assert is_visible(make_task(), school_id=school_id, is_international=False)


def test_task_for_some_schools_is_visible_only_to_them() -> None:
    bus_pass = make_task(schools=[SMU])

    assert is_visible(bus_pass, school_id=SMU.id, is_international=False)
    assert not is_visible(bus_pass, school_id=DAL.id, is_international=False)


def test_international_only_task_is_hidden_from_domestic_students() -> None:
    sin = make_task(is_international_only=True)

    assert is_visible(sin, school_id=DAL.id, is_international=True)
    assert not is_visible(sin, school_id=DAL.id, is_international=False)


def test_inactive_task_is_hidden() -> None:
    assert not is_visible(make_task(is_active=False), school_id=DAL.id, is_international=True)


# --- #22 due dates ---


def test_arrival_relative_deadline_counts_days_from_arrival() -> None:
    # #22 acceptance: arrival Sep 3 + 14 days → SIN due Sep 17.
    sin = make_task(deadline_type="arrival_relative", deadline_days_offset=14)

    assert due_date(sin, arrival=date(2026, 9, 3)) == date(2026, 9, 17)


def test_deadline_on_arrival_day() -> None:
    task = make_task(deadline_type="arrival_relative", deadline_days_offset=0)

    assert due_date(task, arrival=date(2026, 9, 3)) == date(2026, 9, 3)


def test_fixed_deadline_ignores_arrival() -> None:
    taxes = make_task(deadline_type="fixed_date", fixed_deadline_date=date(2027, 4, 30))

    assert due_date(taxes, arrival=date(2026, 9, 3)) == date(2027, 4, 30)


def test_no_deadline() -> None:
    assert due_date(make_task(), arrival=date(2026, 9, 3)) is None


# --- #20 blocked tasks ---


@pytest.mark.parametrize(
    ("status", "finished"),
    [("not_started", False), ("in_progress", False), ("applied", True), ("done", True)],
)
def test_done_and_applied_count_as_finished(status: str, finished: bool) -> None:
    assert is_finished(status) is finished


def test_unfinished_prerequisite_blocks() -> None:
    sin = make_task(1)
    bank = make_task(2, prerequisites=[sin])

    assert blocked_by(bank, visible_ids={1, 2}, statuses={1: "in_progress"}) == [sin]


def test_prerequisite_without_a_status_blocks() -> None:
    sin = make_task(1)
    bank = make_task(2, prerequisites=[sin])

    assert blocked_by(bank, visible_ids={1, 2}, statuses={}) == [sin]


@pytest.mark.parametrize("status", ["applied", "done"])
def test_finished_prerequisite_unblocks(status: str) -> None:
    sin = make_task(1)
    bank = make_task(2, prerequisites=[sin])

    assert blocked_by(bank, visible_ids={1, 2}, statuses={1: status}) == []


def test_prerequisite_the_student_cannot_see_never_blocks() -> None:
    # #20: a domestic student never sees SIN, so it can't lock their bank account task.
    sin = make_task(1, is_international_only=True)
    bank = make_task(2, prerequisites=[sin])

    assert blocked_by(bank, visible_ids={2}, statuses={}) == []
