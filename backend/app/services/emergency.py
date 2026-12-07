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
    for_country = Consulate.country_code == country_code.upper()
    result = await db.execute(select(Consulate).where(for_country, Consulate.is_active.is_(True)))
    return result.scalar_one_or_none()


# #64: the 15 most common home countries Group 6 named. The "All consulates" box lists only
# these until the student searches; a search covers every seeded country.
ALL_CONSULATES_BOX_COUNTRIES = frozenset(
    {"IN", "CN", "NG", "BD", "PK", "PH", "VN", "NP", "US", "GB", "SA", "KR", "FR", "BR", "MX"}
)


async def list_consulates(db: AsyncSession) -> list[Consulate]:
    """#64: every active consulate, by country name, so the box's search can find any of them."""
    result = await db.scalars(
        select(Consulate).where(Consulate.is_active.is_(True)).order_by(Consulate.country_name)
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
    shown = select(EmergencyContact).where(EmergencyContact.is_active.is_(True), for_school)
    result = await db.execute(shown.order_by(EmergencyContact.sort_order, EmergencyContact.id))
    contacts = [EmergencyContactOut.model_validate(row) for row in result.scalars()]
    consulate = await get_consulate(db, home_country)
    consulates = [ConsulateOut.model_validate(row) for row in await list_consulates(db)]
    return EmergencyResponse(
        school=_school_summary(school),
        contacts=contacts,
        home_country=home_country,
        consulate=ConsulateOut.model_validate(consulate) if consulate else None,
        consulates=consulates,
        featured_country_codes=sorted(ALL_CONSULATES_BOX_COUNTRIES),
    )


def _school_summary(school: School | None) -> SchoolSummary | None:
    return SchoolSummary(short_name=school.short_name, name=school.name) if school else None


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
