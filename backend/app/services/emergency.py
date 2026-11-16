from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Consulate, EmergencyContact, School, StudentProfile, User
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


# #64: the 15 most common home countries Group 6 named; only these appear in the "All
# consulates" box. A student from any other seeded country still gets their own consulate.
ALL_CONSULATES_BOX_COUNTRIES = frozenset(
    {"IN", "CN", "NG", "BD", "PK", "PH", "VN", "NP", "US", "GB", "SA", "KR", "FR", "BR", "MX"}
)


async def list_consulates(db: AsyncSession) -> list[Consulate]:
    """#64: the active consulates for the "All consulates" box (Group 6's 15), by country name."""
    result = await db.scalars(
        select(Consulate)
        .where(
            Consulate.is_active.is_(True),
            Consulate.country_code.in_(ALL_CONSULATES_BOX_COUNTRIES),
        )
        .order_by(Consulate.country_name)
    )
    return list(result)


async def get_emergency_info(
    db: AsyncSession,
    school: School | None = None,
    home_country: str | None = None,
) -> EmergencyResponse:
    """#63/#64: everything the Emergency page shows, in one cacheable payload: the Halifax-wide
    rows, plus `school`'s campus rows and the consulate for `home_country` when given."""
    for_school = EmergencyContact.school_id.is_(None)
    if school is not None:
        for_school = or_(for_school, EmergencyContact.school_id == school.id)
    result = await db.execute(
        select(EmergencyContact)
        .where(EmergencyContact.is_active.is_(True), for_school)
        .order_by(EmergencyContact.sort_order, EmergencyContact.id)
    )
    consulate = await get_consulate(db, home_country)
    return EmergencyResponse(
        school=SchoolSummary(short_name=school.short_name, name=school.name) if school else None,
        contacts=[EmergencyContactOut.model_validate(row) for row in result.scalars()],
        home_country=home_country,
        consulate=ConsulateOut.model_validate(consulate) if consulate else None,
        consulates=[ConsulateOut.model_validate(row) for row in await list_consulates(db)],
    )


async def get_emergency_info_for(db: AsyncSession, user: User | None) -> EmergencyResponse:
    """#63/#64: personalised from the student's onboarding answers when there are any; signed
    out, or before onboarding, only the Halifax-wide numbers."""
    profile = None
    if user is not None:
        profile = await db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
    if profile is None:
        return await get_emergency_info(db)
    school = await db.get(School, profile.school_id) if profile.school_id else None
    return await get_emergency_info(db, school=school, home_country=profile.home_country)
