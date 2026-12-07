from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.api.v1.errors import unprocessable
from app.core.config import get_settings
from app.core.db import get_db
from app.schemas.assistant import AskIn, AskOut, ConversationOut
from app.services import assistant as service
from app.services.answerers import build_answerer
from app.services.assistant_usage import DailyLimitReached

router = APIRouter(prefix="/assistant", tags=["assistant"])

# 503, not 429: the Ask page reads 429 as the student's daily limit (no Retry), while this is a
# passing problem with the model (e.g. the free model is rate limited) that Retry can fix.
ASSISTANT_UNAVAILABLE = "The assistant can't answer right now. Please try again in a moment."
DAILY_LIMIT_REACHED = "You've reached today's question limit."

Db = Annotated[AsyncSession, Depends(get_db)]


def get_answerer() -> service.Answerer:
    """Where answers come from: LLM_PROVIDER (keyword by default, or openrouter) (#47)."""
    return build_answerer(get_settings())


AnswererDep = Annotated[service.Answerer, Depends(get_answerer)]


@router.get("/conversation", response_model=ConversationOut)
async def get_conversation(user: VerifiedUser, db: Db) -> ConversationOut:
    """#57: the student's current conversation, so it reopens where they left it."""
    return await service.get_current_conversation(db, user)


@router.post(
    "/conversation/messages",
    response_model=AskOut,
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_429_TOO_MANY_REQUESTS: {
            "description": f"{DAILY_LIMIT_REACHED} Retry-After: seconds to Halifax midnight"
        },
        status.HTTP_503_SERVICE_UNAVAILABLE: {"description": ASSISTANT_UNAVAILABLE},
    },
)
async def ask_question(body: AskIn, user: VerifiedUser, db: Db, answerer: AnswererDep) -> AskOut:
    """#57: saves the question and its answer; 422 for a blank, too long or SIN question; 429
    after today's limit (#52); 503 (nothing saved) when the model can't answer right now."""
    try:
        return await service.ask(db, user, body.question, answerer)
    except service.QuestionRejected as error:
        # A plain 422: Starlette renamed the constant between versions.
        raise unprocessable(error) from error
    except DailyLimitReached as error:
        headers = {"Retry-After": str(error.retry_after)}
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, DAILY_LIMIT_REACHED, headers
        ) from error
    except service.AssistantUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, ASSISTANT_UNAVAILABLE) from error


@router.post("/conversations", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def start_new_conversation(user: VerifiedUser, db: Db) -> ConversationOut:
    """#57 "New conversation": an empty current conversation; the old one is kept."""
    return await service.start_new_conversation(db, user)
