"""The deadline reminder email (#60) as plain text and HTML.

The HTML is written for email clients, not browsers: Gmail strips <style> blocks in some views
and Outlook lays out with Word, so it uses only tables and inline styles, a "bulletproof" button
(a link inside a coloured table cell) and no images. Colours are the web app's design tokens
(frontend/src/styles.css).
"""

from dataclasses import dataclass
from datetime import date
from html import escape

PRIMARY = "#1b6a7a"  # Harbour Teal
TEXT = "#1f2a30"  # Ink
MUTED = "#56636b"
PAGE = "#f7f8f6"  # Fog
SURFACE = "#ffffff"
FONT = "Arial, Helvetica, sans-serif"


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


def reminder_text(r: DeadlineReminder, task_link: str, settings_link: str) -> str:
    description = f"{r.description}\n\n" if r.description else ""
    return (
        f"{r.title}\n"
        f"Due {long_date(r.due)}\n\n"
        f"{description}"
        f"Open task: {task_link}\n\n"
        "You're getting this because deadline reminders are on.\n"
        f"Manage notifications: {settings_link}\n"
    )


def reminder_html(r: DeadlineReminder, task_link: str, settings_link: str) -> str:
    title, description, due = escape(r.title), escape(r.description), escape(long_date(r.due))
    task_link, settings_link = escape(task_link, quote=True), escape(settings_link, quote=True)
    description_row = (
        f'<tr><td style="padding:0 0 24px;font:16px/24px {FONT};color:{TEXT};">'
        f"{description}</td></tr>"
        if description
        else ""
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
</head>
<body style="margin:0;padding:0;background:{PAGE};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
 style="background:{PAGE};">
<tr><td align="center" style="padding:24px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
 style="max-width:560px;background:{SURFACE};border-radius:8px;">
<tr><td style="padding:24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="padding:0 0 8px;font:bold 14px/20px {FONT};color:{PRIMARY};">HfxStart</td></tr>
<tr><td style="padding:0 0 4px;font:bold 22px/28px {FONT};color:{TEXT};">{title}</td></tr>
<tr><td style="padding:0 0 16px;font:16px/24px {FONT};color:{MUTED};">Due {due}</td></tr>
{description_row}
<tr><td style="padding:0 0 24px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="{PRIMARY}" style="border-radius:6px;background:{PRIMARY};">
<a href="{task_link}" target="_blank"
 style="display:inline-block;padding:12px 24px;font:bold 16px/20px {FONT};color:#ffffff;
text-decoration:none;border-radius:6px;">Open task</a>
</td></tr></table>
</td></tr>
<tr><td style="font:13px/20px {FONT};color:{MUTED};">
You're getting this because deadline reminders are on.
<a href="{settings_link}" style="color:{PRIMARY};">Manage notifications</a>
</td></tr>
</table>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
"""
