from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.models.notifications import UNSUBSCRIBE_TOKEN_LENGTH
from app.schemas.notifications import EmailType, Unsubscribed
from app.services import notification_settings as service

# No sign-in: the token in the email link says whose switch it is.
router = APIRouter(prefix="/notifications", tags=["notifications"])

Db = Annotated[AsyncSession, Depends(get_db)]
Token = Annotated[str, Query(max_length=UNSUBSCRIBE_TOKEN_LENGTH)]
Type = Annotated[EmailType, Query(alias="type")]


@router.post("/unsubscribe", response_model=Unsubscribed)
async def unsubscribe(token: Token, email_type: Type, db: Db) -> Unsubscribed:
    """#186: one-click unsubscribe (RFC 8058). POST only, so link scanners can't unsubscribe."""
    # Mail apps send the form body `List-Unsubscribe=One-Click`; the query says what to turn off.
    try:
        await service.unsubscribe(db, token, email_type)
    except service.InvalidUnsubscribeLink:
        detail = "This unsubscribe link is not valid."
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail) from None
    return Unsubscribed(type=email_type)
