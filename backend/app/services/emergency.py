from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Consulate, EmergencyContact
from app.schemas.emergency import (
    ConsulateOut,
    EmergencyContactOut,
    EmergencyResponse,
    SchoolSummary,
)


async def get_consulate(db: AsyncSession, country_code: str | None) -> Consulate | None:
    """#64: the active consulate for a home country, or None (the client shows the directory)."""
    if not country_code:
        return None
    result = await db.execute(
        select(Consulate).where(
            Consulate.country_code == country_code.upper(), Consulate.is_active.is_(True)
        )
    )
    return result.scalar_one_or_none()


async def get_emergency_info(
    db: AsyncSession,
    school: SchoolSummary | None = None,
    home_country: str | None = None,
) -> EmergencyResponse:
    """#63/#64: everything the Emergency page shows, in one cacheable payload.

    `school` and `home_country` come from the signed-in student's profile once it exists (#13);
    until then callers pass None and only the Halifax-wide numbers are returned.
    """
    result = await db.execute(
        select(EmergencyContact)
        .where(EmergencyContact.is_active.is_(True))
        .order_by(EmergencyContact.sort_order, EmergencyContact.id)
    )
    consulate = await get_consulate(db, home_country)
    return EmergencyResponse(
        school=school,
        contacts=[EmergencyContactOut.model_validate(row) for row in result.scalars()],
        home_country=home_country,
        consulate=ConsulateOut.model_validate(consulate) if consulate else None,
    )
