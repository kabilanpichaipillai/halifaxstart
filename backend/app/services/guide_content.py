"""#23/#110: the rules a guide's steps must follow, whoever writes them: the seed loader
(guides.json) and the admin step editor (A9). One copy, so an admin can never save a guide the
seed would refuse, and the guide engine (guide_flow.py) can rely on them.

Steps are the guide page's own dicts ({"id", "type", "options", "goTo", "variesBy", ...}). Free of
the database and FastAPI, so it can be unit tested on its own."""

from typing import Any

# TechSpec step types. None of them takes typed input: questions are fixed choices (CLAUDE.md §8).
GUIDE_STEP_TYPES = {"info", "question", "checklist", "link_out"}


class GuideContentError(ValueError):
    """The guide can't be saved as it stands; the message names the step and the problem."""


def check_guide(name: str, steps: list[dict[str, Any]], task_slugs: set[str]) -> None:
    """Raises GuideContentError for the first problem found. `name` starts each message (the
    guide's slug), and `task_slugs` are the tasks a pause may link to."""
    ids = [step["id"] for step in steps]
    if not ids or len(ids) != len(set(ids)):
        raise GuideContentError(f"guide {name} needs steps with different ids")
    # The questions before each step, the only ones its content may depend on.
    earlier: dict[str, dict[str, Any]] = {}
    for index, step in enumerate(steps):
        where = f"guide {name} step {step['id']}"
        _check_step(where, step, ids, task_slugs)
        if step.get("finish") and index != len(steps) - 1:
            raise GuideContentError(f"{where} finishes the guide but is not the last step")
        _check_variants(where, step, earlier)
        if step["type"] == "question":
            earlier[step["id"]] = step


def _check_step(where: str, step: dict[str, Any], ids: list[str], task_slugs: set[str]) -> None:
    if step["type"] not in GUIDE_STEP_TYPES:
        raise GuideContentError(f"{where} has unknown type {step['type']}")
    options = step.get("options") or []
    if step["type"] == "question" and len(options) < 2:
        # Fixed choices only, never a text box (CLAUDE.md §8).
        raise GuideContentError(f"{where} needs at least two choices")
    for option in options:
        if option.get("goTo") and option["goTo"] not in ids:
            raise GuideContentError(f"{where} goes to unknown step {option['goTo']}")
        pause_task = (option.get("pause") or {}).get("task")
        if pause_task and pause_task not in task_slugs:
            raise GuideContentError(f"{where} links unknown task {pause_task}")


def _check_variants(where: str, step: dict[str, Any], earlier: dict[str, dict[str, Any]]) -> None:
    """#24: a step that changes with an earlier answer (online or in person) needs one variant
    for each choice that carries on, so every student sees content meant for them."""
    if not step.get("variesBy"):
        return
    question = earlier.get(step["variesBy"])
    if question is None:
        raise GuideContentError(
            f"{where} varies by {step['variesBy']}, not an earlier question"
        )
    choices = {o["value"] for o in question["options"] if not o.get("pause")}
    if set(step.get("variants") or {}) != choices:
        raise GuideContentError(f"{where} needs one variant for each of {sorted(choices)}")
