from typing import Annotated

from fastapi import Depends, HTTPException, status

from app.models import User


async def get_current_user() -> User:
    """The signed-in user, or 401.

    Placeholder until sign-in sessions exist (#127): nobody is signed in yet, so every protected
    route answers 401 "Not signed in", the same as the frontend mock does when signed out. Replace
    this body with the session-cookie lookup; routes depend on `CurrentUser` and need no change.
    Tests override it through `app.dependency_overrides`.
    """
    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not signed in")


CurrentUser = Annotated[User, Depends(get_current_user)]
