"""#61: queue the next-step email after a status change, for every route that can finish a task."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.background_email import BackgroundEmail
from app.models import User
from app.schemas.checklist import StatusResult
from app.services.email import send_next_step_email
from app.services.next_step import next_step_email


async def email_next_step(
    db: AsyncSession, user: User, result: StatusResult, mailer: BackgroundEmail
) -> StatusResult:
    """Sends it after the response (so the status change is never slowed by the mail server) and
    hands back `result` unchanged for the toast."""
    email = await next_step_email(db, user, result)
    if email is not None:
        mailer.send(send_next_step_email, email.to, email.next_step, email.unsubscribe_token)
    return result
