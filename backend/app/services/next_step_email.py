"""The next-step email (#61), as plain text and HTML."""

# The wording and markup live in templates/next_step*.{txt,html}, built for email clients like the
# deadline reminder (see deadline_reminder.html).

from collections.abc import Callable
from dataclasses import dataclass
from html import escape
from pathlib import Path
from string import Template

from app.schemas.checklist import TaskRef
from app.services.reminder_email import EmailLinks

_TEMPLATES = Path(__file__).parent / "templates"
TEXT_TEMPLATE = Template((_TEMPLATES / "next_step.txt").read_text(encoding="utf-8"))
HTML_TEMPLATE = Template((_TEMPLATES / "next_step.html").read_text(encoding="utf-8"))
ROW_TEMPLATE = Template((_TEMPLATES / "next_step_row.html").read_text(encoding="utf-8"))

# Builds a full web-app URL from a path such as /tasks/12.
UrlFor = Callable[[str], str]


@dataclass(frozen=True)
class NextStep:
    """The task the student just finished and the library tasks that finishing it unlocked."""

    finished: str
    unlocked: list[TaskRef]


def task_path(task: TaskRef) -> str:
    """The task page in the web app (frontend TaskRow's taskPath for a library task)."""
    return f"/tasks/{task.id}"


def _fields(n: NextStep, links: EmailLinks) -> dict[str, str]:
    titles = ", ".join(task.title for task in n.unlocked)
    urls = dict(checklist_link=links.action, settings_link=links.settings)
    urls["unsubscribe_link"] = links.unsubscribe
    return dict(finished=n.finished, unlocked_titles=titles, **urls)


def next_step_text(n: NextStep, links: EmailLinks, url_for: UrlFor) -> str:
    lines = "\n".join(f"- {task.title}: {url_for(task_path(task))}" for task in n.unlocked)
    return TEXT_TEMPLATE.substitute(_fields(n, links), task_lines=lines)


def _html_row(task: TaskRef, url_for: UrlFor) -> str:
    link = url_for(task_path(task))
    return ROW_TEMPLATE.substitute(title=escape(task.title), task_link=escape(link))


def next_step_html(n: NextStep, links: EmailLinks, url_for: UrlFor) -> str:
    fields = {name: escape(value) for name, value in _fields(n, links).items()}
    rows = "".join(_html_row(task, url_for) for task in n.unlocked)
    return HTML_TEMPLATE.substitute(fields, task_rows=rows)
