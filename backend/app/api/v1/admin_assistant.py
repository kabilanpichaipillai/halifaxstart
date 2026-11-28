"""#52b (A7): admin Assistant monitor endpoints and the daily question limit."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser
from app.core.db import get_db
from app.schemas.admin_assistant import (
    AddressedIn,
    AssistantSummaryOut,
    LimitIn,
    LimitOut,
    UnansweredOut,
)
from app.services import admin_assistant as service

router = APIRouter(prefix="/admin/assistant", tags=["admin"])

Db = Annotated[AsyncSession, Depends(get_db)]

NOT_FOUND = HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")


@router.get("/summary", response_model=AssistantSummaryOut)
async def get_summary(admin: AdminUser, db: Db) -> dict:
    """Today's questions asked and unanswered, the estimated cost and the daily limit."""
    return await service.summary(db)


@router.get("/unanswered", response_model=list[UnansweredOut])
async def list_unanswered(
    admin: AdminUser, db: Db, include_addressed: bool = False
) -> list[UnansweredOut]:
    """Questions with no verified answer, most asked first. Addressed ones only on request."""
    return await service.list_unanswered(db, include_addressed)


@router.patch("/unanswered/{question_id}", response_model=UnansweredOut)
async def set_addressed(
    question_id: int, body: AddressedIn, admin: AdminUser, db: Db
) -> UnansweredOut:
    try:
        return await service.set_addressed(db, question_id, body.is_addressed)
    except service.UnansweredNotFound:
        raise NOT_FOUND from None


@router.put("/limit", response_model=LimitOut)
async def set_limit(body: LimitIn, admin: AdminUser, db: Db) -> LimitOut:
    """How many questions each student may ask a day, from now on."""
    return LimitOut(daily_limit=await service.set_limit(db, body.limit, admin))
