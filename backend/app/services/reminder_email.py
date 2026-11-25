"""The deadline reminder email (#60) as plain text and HTML.

The HTML is written for email clients, not browsers: Gmail strips <style> blocks in some views
and Outlook lays out with Word, so it uses only tables and inline styles, a "bulletproof" button
(a link inside a coloured table cell) and no images. Colours are the web app's design tokens
(frontend/src/styles.css).
"""

from dataclasses import dataclass
from html import escape

PRIMARY = "#1b6a7a"  # Harbour Teal
TEXT = "#1f2a30"  # Ink
MUTED = "#56636b"
PAGE = "#f7f8f6"  # Fog
SURFACE = "#ffffff"
FONT = "Arial, Helvetica, sans-serif"


@dataclass(frozen=True)
class ReminderContent:
    title: str
    description: str
    due: str  # already formatted, e.g. "Thursday, 17 September 2026"
    task_link: str
    settings_link: str


def reminder_text(c: ReminderContent) -> str:
    description = f"{c.description}\n\n" if c.description else ""
    return (
        f"{c.title}\n"
        f"Due {c.due}\n\n"
        f"{description}"
        f"Open task: {c.task_link}\n\n"
        "You're getting this because deadline reminders are on.\n"
        f"Manage notifications: {c.settings_link}\n"
    )


def reminder_html(c: ReminderContent) -> str:
    title, description, due = escape(c.title), escape(c.description), escape(c.due)
    task_link, settings_link = escape(c.task_link, quote=True), escape(c.settings_link, quote=True)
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
