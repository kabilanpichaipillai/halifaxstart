import pytest

from app.services.task_graph import find_cycle


@pytest.mark.parametrize(
    "graph",
    [
        {},
        {"sin": []},
        {"bank": ["sin"], "sin": []},
        # Two tasks sharing a prerequisite is a diamond, not a loop.
        {"gic": ["bank"], "bank": ["sin"], "taxes": ["sin"], "sin": []},
        # A prerequisite outside the graph (e.g. a task hidden from the student) is not a loop.
        {"bank": ["sin"]},
    ],
)
def test_no_cycle(graph: dict[str, list[str]]) -> None:
    assert find_cycle(graph) is None


def test_task_depending_on_itself_is_a_cycle() -> None:
    assert find_cycle({"sin": ["sin"]}) == ["sin", "sin"]


def test_two_task_cycle_names_both_tasks() -> None:
    assert find_cycle({"bank": ["sin"], "sin": ["bank"]}) == ["bank", "sin", "bank"]


def test_longer_cycle_is_reported_as_a_path() -> None:
    graph = {"gic": ["bank"], "bank": ["sin"], "sin": ["gic"], "phone": []}

    assert find_cycle(graph) == ["gic", "bank", "sin", "gic"]


def test_cycle_behind_an_acyclic_entry_point_is_found() -> None:
    graph = {"taxes": ["sin"], "sin": ["bank"], "bank": ["sin"]}

    assert find_cycle(graph) == ["sin", "bank", "sin"]
