"""#15: the optional address on the Profile page. Only its owner ever reads it."""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import VerifiedUser
from app.api.v1.errors import UNPROCESSABLE, unprocessable
from app.core.db import get_db
from app.schemas.address import AddressIn, AddressOut, AddressQuery, AddressSuggestions
from app.services import student_address as service
from app.services.address_search import AddressSearch, AddressSearchUnavailable, get_address_search

logger = logging.getLogger(__name__)

Db = Annotated[AsyncSession, Depends(get_db)]
Search = Annotated[AddressSearch, Depends(get_address_search)]

router = APIRouter(prefix="/profile/address", tags=["profile"])


@router.get("", response_model=AddressOut)
async def get_address(user: VerifiedUser, db: Db) -> AddressOut:
    return AddressOut(address=await service.get_address(db, user))


@router.put(
    "",
    response_model=AddressOut,
    responses={
        status.HTTP_409_CONFLICT: {"description": "Onboarding not started"},
        UNPROCESSABLE: {"description": "Refused"},
    },
)
async def save_address(body: AddressIn, user: VerifiedUser, db: Db) -> AddressOut:
    try:
        return AddressOut(address=await service.save_address(db, user, body.address))
    except service.ProfileNotStarted:
        raise HTTPException(status.HTTP_409_CONFLICT, "Finish onboarding first") from None
    except service.AddressRefused as error:
        raise unprocessable(error) from None


@router.delete("", response_model=AddressOut)
async def clear_address(user: VerifiedUser, db: Db) -> AddressOut:
    """Clear: the app then works as before, with directions from the campus."""
    await service.clear_address(db, user)
    return AddressOut(address=None)


@router.get(
    "/suggestions",
    response_model=AddressSuggestions,
    responses={UNPROCESSABLE: {"description": "Refused"}},
)
async def suggest_addresses(
    q: Annotated[AddressQuery, Query()], user: VerifiedUser, search: Search
) -> AddressSuggestions:
    """Suggestions start at the 3rd character. A search that is down gives none, never an error:
    the student can still save what they typed."""
    try:
        service.refuse_sin(q)
    except service.AddressRefused as error:
        raise unprocessable(error) from None
    try:
        return AddressSuggestions(suggestions=await search.suggest(q))
    except AddressSearchUnavailable as error:
        logger.warning("Address search unavailable: %s", error)
        return AddressSuggestions(suggestions=[])
