"""The Monday summary email (#187), as plain text and HTML."""

# The wording and markup live in templates/weekly_summary*.{txt,html}, built for email clients like
# the deadline reminder (see deadline_reminder.html).

from html import escape
from pathlib import Path
from string import Template

from app.services.reminder_email import EmailLinks, long_date
from app.services.weekly_summary_rules import Deadline, WeeklySummary

_TEMPLATES = Path(__file__).parent / "templates"
TEXT_TEMPLATE = Template((_TEMPLATES / "weekly_summary.txt").read_text(encoding="utf-8"))
HTML_TEMPLATE = Template((_TEMPLATES / "weekly_summary.html").read_text(encoding="utf-8"))
ROW_TEMPLATE = Template((_TEMPLATES / "weekly_summary_row.html").read_text(encoding="utf-8"))
NO_DEADLINES = "No deadlines coming up."


def tasks(count: int) -> str:
    return "1 task" if count == 1 else f"{count} tasks"


def _fields(s: WeeklySummary, links: EmailLinks) -> dict[str, str]:
    counts = dict(percent=str(s.percent), done=str(s.done), total=str(s.total))
    urls = dict(checklist_link=links.action, settings_link=links.settings)
    urls["unsubscribe_link"] = links.unsubscribe
    return dict(tasks_left=tasks(s.tasks_left), **counts, **urls)


def _text_line(deadline: Deadline) -> str:
    return f"- {long_date(deadline.due)}: {deadline.title}"


def summary_text(s: WeeklySummary, links: EmailLinks) -> str:
    lines = "\n".join(_text_line(d) for d in s.deadlines) or NO_DEADLINES
    return TEXT_TEMPLATE.substitute(_fields(s, links), deadlines=lines)


def _html_row(title: str, due: str) -> str:
    return ROW_TEMPLATE.substitute(title=escape(title), due=escape(due))


def summary_html(s: WeeklySummary, links: EmailLinks) -> str:
    fields = {name: escape(value) for name, value in _fields(s, links).items()}
    rows = "".join(_html_row(d.title, long_date(d.due)) for d in s.deadlines)
    return HTML_TEMPLATE.substitute(fields, deadline_rows=rows or _html_row(NO_DEADLINES, ""))
