"""#23/#110: the rules a guide's steps must follow, whoever writes them: the seed loader
(guides.json) and the admin step editor (A9). One copy, so an admin can never save a guide the
seed would refuse, and the guide engine (guide_flow.py) can rely on them.

Steps are the guide page's own dicts ({"id", "type", "options", "goTo", "variesBy", ...}). No
queries and no FastAPI, so the checks can be unit tested on their own."""

from typing import Any

from app.models import GuidedApplication, GuideStep

# TechSpec step types. None of them takes typed input: questions are fixed choices (CLAUDE.md §8).
GUIDE_STEP_TYPES = {"info", "question", "checklist", "link_out"}
# A question is a choice, so it needs at least two answers.
MIN_QUESTION_CHOICES = 2


class GuideContentError(ValueError):
    """The guide can't be saved as it stands; the message names the step and the problem."""


def check_guide(name: str, steps: list[dict[str, Any]], task_slugs: set[str]) -> None:
    """Raises GuideContentError for the first problem found. `name` starts each message (the
    guide's slug), and `task_slugs` are the tasks a pause may link to."""
    ids = _step_ids(name, steps)
    # The questions before each step, the only ones its content may depend on.
    earlier: dict[str, dict[str, Any]] = {}
    for index, step in enumerate(steps):
        where = f"guide {name} step {step['id']}"
        _check_step(where, step, ids, task_slugs)
        _check_finish_is_last(where, step, is_last=index == len(steps) - 1)
        _check_variants(where, step, earlier)
        if step["type"] == "question":
            earlier[step["id"]] = step


def _step_ids(name: str, steps: list[dict[str, Any]]) -> list[str]:
    ids = [step["id"] for step in steps]
    if not ids or len(ids) != len(set(ids)):
        raise GuideContentError(f"guide {name} needs steps with different ids")
    return ids


def _check_finish_is_last(where: str, step: dict[str, Any], is_last: bool) -> None:
    if step.get("finish") and not is_last:
        raise GuideContentError(f"{where} finishes the guide but is not the last step")


def _check_step(where: str, step: dict[str, Any], ids: list[str], task_slugs: set[str]) -> None:
    if step["type"] not in GUIDE_STEP_TYPES:
        raise GuideContentError(f"{where} has unknown type {step['type']}")
    _check_require_all(where, step)
    options = step.get("options") or []
    if step["type"] == "question" and len(options) < MIN_QUESTION_CHOICES:
        # Fixed choices only, never a text box (CLAUDE.md §8).
        raise GuideContentError(f"{where} needs at least two choices")
    for option in options:
        _check_option(where, option, ids, task_slugs)


def _check_require_all(where: str, step: dict[str, Any]) -> None:
    """#23: only a checklist can ask for every tick before Next, and only with true or false."""
    if "requireAll" not in step:
        return
    if step["type"] != "checklist" or not isinstance(step["requireAll"], bool):
        raise GuideContentError(
            f"{where} has requireAll, which needs a checklist and true or false"
        )


def _check_option(where: str, option: dict[str, Any], ids: list[str], task_slugs: set[str]) -> None:
    """Where a choice leads must exist: the step it goes to, or the task its pause links."""
    go_to = option.get("goTo")
    if go_to and go_to not in ids:
        raise GuideContentError(f"{where} goes to unknown step {go_to}")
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
        raise GuideContentError(f"{where} varies by {step['variesBy']}, not an earlier question")
    choices = {o["value"] for o in question["options"] if not o.get("pause")}
    if set(step.get("variants") or {}) != choices:
        raise GuideContentError(f"{where} needs one variant for each of {sorted(choices)}")


def guide_steps(guide: GuidedApplication, rows: list[dict[str, Any]]) -> list[GuideStep]:
    """The guide's steps in the given order, reusing the rows it already has by step id (so a
    step keeps its database row when only its content or position changes)."""
    existing = {step.step_key: step for step in guide.steps}
    steps = []
    for number, row in enumerate(rows, start=1):
        step = existing.get(row["id"]) or GuideStep(step_key=row["id"])
        step.step_number = number
        step.step_type = row["type"]
        step.content_payload = {k: v for k, v in row.items() if k not in ("id", "type")}
        steps.append(step)
    return steps
