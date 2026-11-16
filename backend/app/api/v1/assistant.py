from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.core.db import get_db
from app.schemas.assistant import AskIn, AskOut, ConversationOut
from app.services import assistant as service

router = APIRouter(prefix="/assistant", tags=["assistant"])

Db = Annotated[AsyncSession, Depends(get_db)]


def get_answerer() -> service.Answerer:
    """Where answers come from. The grounded assistant (F5.2/F5.3) replaces this one."""
    return service.CannedAnswerer()


AnswererDep = Annotated[service.Answerer, Depends(get_answerer)]


@router.get("/conversation", response_model=ConversationOut)
async def get_conversation(user: VerifiedUser, db: Db) -> ConversationOut:
    """#57: the student's current conversation, so it reopens where they left it."""
    return await service.get_current_conversation(db, user)


@router.post("/conversation/messages", response_model=AskOut, status_code=status.HTTP_201_CREATED)
async def ask_question(body: AskIn, user: VerifiedUser, db: Db, answerer: AnswererDep) -> AskOut:
    """#57: saves the question and its answer; 422 for a blank, too long or SIN question."""
    try:
        return await service.ask(db, user, body.question, answerer)
    except service.QuestionRejected as error:
        # A plain 422: Starlette renamed the constant between versions.
        raise HTTPException(422, str(error)) from error


@router.post("/conversations", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def start_new_conversation(user: VerifiedUser, db: Db) -> ConversationOut:
    """#57 "New conversation": an empty current conversation; the old one is kept."""
    return await service.start_new_conversation(db, user)
