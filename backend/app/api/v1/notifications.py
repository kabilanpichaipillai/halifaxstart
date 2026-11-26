from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.core.db import get_db
from app.schemas.notifications import NotificationSwitches, NotificationSwitchesUpdate
from app.services import notification_settings as service

# The signed-in settings page. One-click unsubscribe (no sign-in) is in unsubscribe.py.
router = APIRouter(prefix="/notifications", tags=["notifications"])

Db = Annotated[AsyncSession, Depends(get_db)]


@router.get("/settings", response_model=NotificationSwitches)
async def get_settings(user: VerifiedUser, db: Db) -> NotificationSwitches:
    """#185: the three switches; all on until the student changes one."""
    return await service.get_switches(db, user)


@router.patch("/settings", response_model=NotificationSwitches)
async def update_settings(
    body: NotificationSwitchesUpdate, user: VerifiedUser, db: Db
) -> NotificationSwitches:
    """#185: change the switches sent (true or false only) and return all three."""
    return await service.update_switches(db, user, body)
