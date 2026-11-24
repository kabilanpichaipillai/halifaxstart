"""#23 guide engine rules: the server's copy of frontend/src/guides/flow.js, so the API enforces
what the guide page shows. A step is the API's step dict ({"id", "type", "options", ...}) and
answers map question step ids to the chosen option value, e.g. {"study-permit": "yes"}.

Kept free of the database and FastAPI so it can be unit tested on its own."""

from typing import Any

Step = dict[str, Any]

# next_step's result when the answer stops the guide (e.g. no study permit).
PAUSED = "paused"
# next_step's result when the answer completes the guide (e.g. "Yes, I submitted it").
FINISH = "finish"


def _index(steps: list[Step], step_id: str) -> int:
    return next((i for i, step in enumerate(steps) if step["id"] == step_id), -1)


def _chosen_option(step: Step, answers: dict[str, Any]) -> Step | None:
    answer = answers.get(step["id"])
    return next((o for o in step.get("options") or [] if o["value"] == answer), None)


def next_step(steps: list[Step], step_id: str, answers: dict[str, Any]) -> str | None:
    """The step after `step_id`: the next in order, the one an answer sends the student to
    (`goTo`), PAUSED, or FINISH (an answer with `finish`, or a `finish` screen such as the SIN
    guide's confirmation, #24). None while its question is unanswered, or after the last step."""
    index = _index(steps, step_id)
    if index == -1:
        return None
    step = steps[index]
    if step["type"] == "question":
        option = _chosen_option(step, answers)
        if option is None:
            return None
        if option.get("pause"):
            return PAUSED
        if option.get("finish"):
            return FINISH
        if option.get("goTo"):
            return option["goTo"]
    elif step.get("finish"):
        return FINISH
    return steps[index + 1]["id"] if index + 1 < len(steps) else None


def can_reach(steps: list[Step], step_id: str, answers: dict[str, Any]) -> bool:
    """Whether every question before `step_id` is answered with a choice that moves on. This is
    what keeps "no study permit" away from the application step (#24)."""
    target = _index(steps, step_id)
    if target == -1:
        return False
    return all(
        next_step(steps, step["id"], answers) not in (None, PAUSED) for step in steps[:target]
    )


def can_finish(steps: list[Step], answers: dict[str, Any]) -> bool:
    """Whether the answers reach the last step and finish there."""
    last = steps[-1]["id"]
    return can_reach(steps, last, answers) and next_step(steps, last, answers) == FINISH


def valid_answers(steps: list[Step], answers: dict[str, Any]) -> bool:
    """Answers may only name the guide's questions and pick one of their options, so nothing
    else (a SIN number, say) can ever be saved (CLAUDE.md §8)."""
    questions = {step["id"]: step for step in steps if step["type"] == "question"}
    return all(
        step_id in questions
        and any(option["value"] == value for option in questions[step_id]["options"])
        for step_id, value in answers.items()
    )
