from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import EmergencyContact
from app.schemas.emergency import EmergencyContactOut, EmergencyResponse, SchoolSummary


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
    return EmergencyResponse(
        school=school,
        contacts=[EmergencyContactOut.model_validate(row) for row in result.scalars()],
        home_country=home_country,
        # The consulate lookup arrives with #131.
        consulate=None,
    )
