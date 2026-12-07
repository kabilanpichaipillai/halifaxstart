"""Outgoing email. Callers run these in the background; failures are logged, never raised.

Never log message bodies: they contain one-time links.
"""

import asyncio
import logging
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol
from urllib.parse import urlencode

from app.core.config import Settings, get_settings
from app.services.next_step_email import NextStep, next_step_html, next_step_text
from app.services.reminder_email import (
    DeadlineReminder,
    EmailLinks,
    reminder_html,
    reminder_text,
)
from app.services.weekly_summary_email import summary_html, summary_text, tasks
from app.services.weekly_summary_rules import WeeklySummary

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class OutgoingEmail:
    to: str
    subject: str
    body: str
    # Optional HTML version; mail apps show it instead of `body`, which stays the fallback.
    html: str | None = None
    # #186: the one-click unsubscribe address mail apps POST to (List-Unsubscribe, RFC 8058).
    unsubscribe_url: str | None = None


class EmailSender(Protocol):
    async def send(self, email: OutgoingEmail) -> None: ...


def build_message(email: OutgoingEmail, sender: str) -> EmailMessage:
    """Plain text, or multipart/alternative (plain text, then HTML) when there is HTML."""
    message = EmailMessage()
    message["From"] = sender
    message["To"] = email.to
    message["Subject"] = email.subject
    if email.unsubscribe_url is not None:
        message["List-Unsubscribe"] = f"<{email.unsubscribe_url}>"
        message["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    message.set_content(email.body)
    if email.html is not None:
        message.add_alternative(email.html, subtype="html")
    return message


# Seconds to wait for the mail server before the send is logged as failed.
SMTP_TIMEOUT_SECONDS = 15


class SmtpEmailSender:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _send_sync(self, email: OutgoingEmail) -> None:
        s = self._settings
        message = build_message(email, sender=s.email_from)
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=SMTP_TIMEOUT_SECONDS) as smtp:
            if s.smtp_starttls:
                smtp.starttls()
            if s.smtp_username and s.smtp_password:
                smtp.login(s.smtp_username, s.smtp_password)
            smtp.send_message(message)

    async def send(self, email: OutgoingEmail) -> None:
        await asyncio.to_thread(self._send_sync, email)


class DisabledEmailSender:
    """Used when SMTP is not configured. Logs that a message was skipped, not its content."""

    async def send(self, email: OutgoingEmail) -> None:
        logger.warning("SMTP_HOST is not set; skipped email %r", email.subject)


def get_email_sender() -> EmailSender:
    """FastAPI dependency; tests override it with an in-memory outbox."""
    settings = get_settings()
    return SmtpEmailSender(settings) if settings.smtp_host else DisabledEmailSender()


def verification_link(token: str) -> str:
    base = get_settings().frontend_url.rstrip("/")
    return f"{base}/verify-email?{urlencode({'token': token})}"


async def send_verification_email(sender: EmailSender, to: str, token: str) -> None:
    hours = get_settings().verification_token_hours
    email = OutgoingEmail(
        to=to,
        subject="Verify your HfxStart email",
        body=(
            "Welcome to HfxStart!\n\n"
            "Confirm your email address to get deadline reminders:\n"
            f"{verification_link(token)}\n\n"
            f"This link works once and expires in {hours} hours. If it has expired, "
            "use Resend in the app to get a new one.\n\n"
            "If you didn't create an HfxStart account, you can ignore this email.\n"
        ),
    )
    try:
        await sender.send(email)
    except Exception as exc:
        # The student can still use Resend. Log the failure type only: the body holds the link.
        logger.error("Verification email could not be sent: %s", type(exc).__name__)


def reset_link(token: str) -> str:
    base = get_settings().frontend_url.rstrip("/")
    return f"{base}/reset-password?{urlencode({'token': token})}"


async def send_password_reset_email(sender: EmailSender, to: str, token: str) -> None:
    hours = get_settings().reset_token_hours
    email = OutgoingEmail(
        to=to,
        subject="Reset your HfxStart password",
        body=(
            "Someone asked to reset the password for your HfxStart account.\n\n"
            "Choose a new password here:\n"
            f"{reset_link(token)}\n\n"
            f"This link works once and expires in {hours} hour{'' if hours == 1 else 's'}. "
            "If it has expired, use Forgot password in the app to get a new one.\n\n"
            "If you didn't ask for this, you can ignore this email; your password stays the same.\n"
        ),
    )
    try:
        await sender.send(email)
    except Exception as exc:
        # The student can ask again. Log the failure type only: the body holds the link.
        logger.error("Password reset email could not be sent: %s", type(exc).__name__)


def invite_link(token: str) -> str:
    base = get_settings().frontend_url.rstrip("/")
    return f"{base}/signup?{urlencode({'invite': token})}"


async def send_organisation_invite_email(
    sender: EmailSender, to: str, organisation_name: str, token: str, days: int
) -> None:
    email = OutgoingEmail(
        to=to,
        subject=f"You're invited to join {organisation_name} on HfxStart",
        body=(
            f"{organisation_name} has invited you to HfxStart, the checklist for students "
            "starting out in Halifax.\n\n"
            f"Create your account here, using this email address ({to}):\n"
            f"{invite_link(token)}\n\n"
            f"This link works once and expires in {days} days.\n\n"
            "If you weren't expecting this, you can ignore this email.\n"
        ),
    )
    try:
        await sender.send(email)
    except Exception as exc:
        # The admin can send a new invite. Log the failure type only: the body holds the link.
        logger.error("Organisation invite email could not be sent: %s", type(exc).__name__)


def _frontend(path: str) -> str:
    return get_settings().frontend_url.rstrip("/") + path


def notification_settings_link() -> str:
    return _frontend("/settings/notifications")


def unsubscribe_page_link(token: str, email_type: str) -> str:
    """#186: the footer link; the web page turns that email type off without sign-in."""
    return _frontend(f"/unsubscribe?{urlencode({'token': token, 'type': email_type})}")


def one_click_unsubscribe_url(token: str, email_type: str) -> str:
    """#186: what mail apps POST to (through the web app's /api proxy, like Google sign-in)."""
    query = urlencode({"token": token, "type": email_type})
    return _frontend(f"/api/v1/notifications/unsubscribe?{query}")


def _due_in(days: int) -> str:
    return f"{days} day" if days == 1 else f"{days} days"


async def send_deadline_reminder(
    sender: EmailSender, to: str, reminder: DeadlineReminder, unsubscribe_token: str
) -> None:
    unsubscribe = unsubscribe_page_link(unsubscribe_token, "deadline_reminders")
    links = EmailLinks(_frontend(reminder.path), notification_settings_link(), unsubscribe)
    subject = f"{reminder.title} is due in {_due_in(reminder.days_left)}"
    body, html = reminder_text(reminder, links), reminder_html(reminder, links)
    one_click = one_click_unsubscribe_url(unsubscribe_token, "deadline_reminders")
    email = OutgoingEmail(to=to, subject=subject, body=body, html=html, unsubscribe_url=one_click)
    try:
        await sender.send(email)
    except Exception as exc:
        # Already logged as sent (never twice), so it is not retried. Log the failure type only.
        logger.error("Deadline reminder could not be sent: %s", type(exc).__name__)


async def send_weekly_summary(
    sender: EmailSender, to: str, summary: WeeklySummary, unsubscribe_token: str
) -> None:
    unsubscribe = unsubscribe_page_link(unsubscribe_token, "weekly_summary")
    links = EmailLinks(_frontend("/checklist"), notification_settings_link(), unsubscribe)
    subject = f"Your week: {tasks(summary.tasks_left)} left"
    body, html = summary_text(summary, links), summary_html(summary, links)
    one_click = one_click_unsubscribe_url(unsubscribe_token, "weekly_summary")
    email = OutgoingEmail(to=to, subject=subject, body=body, html=html, unsubscribe_url=one_click)
    try:
        await sender.send(email)
    except Exception as exc:
        # Logged as sent for this week, so it is not retried. Log the failure type only.
        logger.error("Weekly summary could not be sent: %s", type(exc).__name__)


async def send_next_step_email(
    sender: EmailSender, to: str, next_step: NextStep, unsubscribe_token: str
) -> None:
    """#61: one email per finished task that unlocked others, each unlocked task linked."""
    unsubscribe = unsubscribe_page_link(unsubscribe_token, "next_step_emails")
    links = EmailLinks(_frontend("/checklist"), notification_settings_link(), unsubscribe)
    subject = f"You finished {next_step.finished}: here's what's next"
    body = next_step_text(next_step, links, _frontend)
    html = next_step_html(next_step, links, _frontend)
    one_click = one_click_unsubscribe_url(unsubscribe_token, "next_step_emails")
    email = OutgoingEmail(to=to, subject=subject, body=body, html=html, unsubscribe_url=one_click)
    try:
        await sender.send(email)
    except Exception as exc:
        # The toast already told the student; not retried. Log the failure type only.
        logger.error("Next-step email could not be sent: %s", type(exc).__name__)
