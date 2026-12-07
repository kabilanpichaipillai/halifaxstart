"""Sending an email after the response, so a slow mail server never delays a page."""

# One dependency instead of BackgroundTasks plus the email sender on every route that emails
# (#6, #10, #114; #177 DPy "Long parameter list"). Tests still swap the sender through
# get_email_sender.

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import BackgroundTasks, Depends

from app.services.email import EmailSender, get_email_sender


@dataclass
class BackgroundEmail:
    tasks: BackgroundTasks
    sender: Annotated[EmailSender, Depends(get_email_sender)]

    def send(self, send_email: Callable[..., Awaitable[None]], *args: object) -> None:
        """Run `send_email(sender, *args)` once the response has gone out."""
        self.tasks.add_task(send_email, self.sender, *args)


Mailer = Annotated[BackgroundEmail, Depends()]
