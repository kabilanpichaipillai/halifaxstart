"""#61 next-step notification: who gets the email after a status change, and what it lists."""

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Task, User
from app.schemas.checklist import StatusResult
from app.services.next_step_email import NextStep
from app.services.notification_settings import get_switches, unsubscribe_tokens


@dataclass(frozen=True)
class NextStepEmail:
    """Everything `send_next_step_email` needs, worked out while the request's session is open."""

    to: str
    next_step: NextStep
    unsubscribe_token: str


async def next_step_email(
    db: AsyncSession, user: User, result: StatusResult
) -> NextStepEmail | None:
    """The one email for this status change, or None.

    `result.unlocked` is already empty on an undo, on a change that unlocked nothing and for
    personal tasks (#20/#21), so those rules need no check of their own here. The toast reads the
    same list from the response, so the switch only ever silences the email.
    """
    if not result.unlocked:
        return None
    if not (await get_switches(db, user)).next_step_emails:
        return None
    finished = await db.get(Task, result.id)
    # Read before unsubscribe_tokens commits, which may expire loaded rows.
    user_id, to, next_step = user.id, user.email, NextStep(finished.title, result.unlocked)
    tokens = await unsubscribe_tokens(db, {user_id})
    return NextStepEmail(to=to, next_step=next_step, unsubscribe_token=tokens[user_id])
