"""The deadline reminder email (#60), as plain text and HTML."""

# The wording and markup live in templates/deadline_reminder.{txt,html}; the HTML file explains
# how it is built for Gmail and Outlook.

from dataclasses import dataclass
from datetime import date
from html import escape
from pathlib import Path
from string import Template

_TEMPLATES = Path(__file__).parent / "templates"
TEXT_TEMPLATE = Template((_TEMPLATES / "deadline_reminder.txt").read_text(encoding="utf-8"))
HTML_TEMPLATE = Template((_TEMPLATES / "deadline_reminder.html").read_text(encoding="utf-8"))


@dataclass(frozen=True)
class DeadlineReminder:
    """What a deadline reminder email says about one task."""

    title: str
    description: str
    due: date
    days_left: int
    # The task's page in the web app, e.g. /tasks/12 or /tasks/personal/40.
    path: str


def long_date(day: date) -> str:
    """e.g. "Thursday, 17 September 2026"."""
    return f"{day:%A}, {day.day} {day:%B %Y}"


@dataclass(frozen=True)
class ReminderLinks:
    """Full URLs: the task, the Notifications page and the #186 unsubscribe page."""

    task: str
    settings: str
    unsubscribe: str


def _fields(r: DeadlineReminder, links: ReminderLinks) -> dict[str, str]:
    urls = dict(task_link=links.task, settings_link=links.settings)
    urls["unsubscribe_link"] = links.unsubscribe
    return dict(title=r.title, description=r.description, due=long_date(r.due), **urls)


def reminder_text(r: DeadlineReminder, links: ReminderLinks) -> str:
    return TEXT_TEMPLATE.substitute(_fields(r, links))


def reminder_html(r: DeadlineReminder, links: ReminderLinks) -> str:
    fields = _fields(r, links)
    return HTML_TEMPLATE.substitute({name: escape(value) for name, value in fields.items()})
