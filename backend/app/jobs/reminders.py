"""Send today's deadline reminders (#60): `python -m app.jobs.reminders`."""

import asyncio
import logging

from app.core.db import SessionLocal, engine
from app.services.email import get_email_sender
from app.services.reminders import send_due_reminders


async def run_once() -> int:
    async with SessionLocal() as db:
        return await send_due_reminders(db, get_email_sender())


async def main() -> None:
    sent = await run_once()
    await engine.dispose()
    print(f"deadline reminders sent: {sent}")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
