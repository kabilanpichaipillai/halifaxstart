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


def _where_the_answer_leads(option: Step) -> str | None:
    """PAUSED, FINISH or the step an answer jumps to; None when it just carries on in order."""
    if option.get("pause"):
        return PAUSED
    if option.get("finish"):
        return FINISH
    return option.get("goTo")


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
        leads_to = _where_the_answer_leads(option)
        if leads_to:
            return leads_to
    elif step.get("finish"):
        return FINISH
    return steps[index + 1]["id"] if index + 1 < len(steps) else None


def path(steps: list[Step], answers: dict[str, Any]) -> list[str]:
    """The step ids these answers lead through, from the first step: it follows each answer's
    jump (`goTo`, #23a AC2) and stops at an unanswered question, a pause, the finish or the last
    step. A jump back to a step already on the path ends it, so a looping answer can't hang."""
    visited: list[str] = []
    step_id = steps[0]["id"] if steps else None
    while step_id is not None and step_id not in visited and _index(steps, step_id) != -1:
        visited.append(step_id)
        following = next_step(steps, step_id, answers)
        step_id = None if following in (PAUSED, FINISH) else following
    return visited


def can_reach(steps: list[Step], step_id: str, answers: dict[str, Any]) -> bool:
    """Whether the answers lead to `step_id`. This keeps "no study permit" away from the
    application step (#24), and lets a jump skip the questions it passes over (#23a)."""
    return step_id in path(steps, answers)


def can_finish(steps: list[Step], answers: dict[str, Any]) -> bool:
    """Whether the answers reach the last step and finish there."""
    last = steps[-1]["id"]
    return can_reach(steps, last, answers) and next_step(steps, last, answers) == FINISH


def valid_answers(steps: list[Step], answers: dict[str, Any]) -> bool:
    """Answers may only name the guide's questions and pick one of their options, so nothing
    else (a SIN number, say) can ever be saved (CLAUDE.md §8)."""
    questions = {step["id"]: step for step in steps if step["type"] == "question"}
    return all(
        step_id in questions and _offers(questions[step_id], value)
        for step_id, value in answers.items()
    )


def _offers(question: Step, value: Any) -> bool:
    """The question has an option with this value."""
    return any(option["value"] == value for option in question["options"])


def fits(steps: list[Step], step_id: str, answers: dict[str, Any]) -> bool:
    """Saved progress still fits the guide: its answers are valid and lead to its step."""
    return valid_answers(steps, answers) and can_reach(steps, step_id, answers)


def status_after(steps: list[Step], step_id: str, answers: dict[str, Any]) -> str:
    """'paused' when the answers stop the guide at this step, else 'in_progress'."""
    return "paused" if next_step(steps, step_id, answers) == PAUSED else "in_progress"
