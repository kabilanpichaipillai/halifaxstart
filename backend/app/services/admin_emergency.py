"""#118/#162 (A10): admins add, edit and turn off the Emergency page's numbers.

The student page (app.services.emergency) reads the same rows, so a save shows there at once.
"""

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.clock import utcnow
from app.models import EmergencyContact, School, User
from app.schemas.emergency import (
    SECTION_ORDER,
    EmergencyContactAdminOut,
    EmergencyContactIn,
    EmergencySection,
)

SLUG_MAX = 100


class ContactNotFound(Exception):
    """No emergency contact with that id (404)."""


class UnknownSchool(ValueError):
    """The row names a school that doesn't exist (422)."""


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "contact"


async def _free_slug(db: AsyncSession, name: str, school: School | None) -> str:
    """A slug no other row has, so the seed loader (which matches on slug) never takes it over."""
    base = _slugify(f"{school.short_name} {name}" if school else name)[: SLUG_MAX - 4]
    taken = set(
        await db.scalars(
            select(EmergencyContact.slug).where(EmergencyContact.slug.like(f"{base}%"))
        )
    )
    slug, suffix = base, 2
    while slug in taken:
        slug, suffix = f"{base}-{suffix}", suffix + 1
    return slug


async def _school(db: AsyncSession, school_id: int | None) -> School | None:
    if school_id is None:
        return None
    school = await db.get(School, school_id)
    if school is None:
        raise UnknownSchool("That school doesn't exist")
    return school


async def _contact(db: AsyncSession, contact_id: int) -> EmergencyContact:
    contact = await db.get(
        EmergencyContact, contact_id, options=[selectinload(EmergencyContact.school)]
    )
    if contact is None:
        raise ContactNotFound
    return contact


async def _out(db: AsyncSession, contact: EmergencyContact) -> EmergencyContactAdminOut:
    editor = await db.get(User, contact.updated_by) if contact.updated_by else None
    return EmergencyContactAdminOut(
        id=contact.id,
        slug=contact.slug,
        section=contact.section,
        name=contact.name,
        phone=contact.phone,
        school_id=contact.school_id,
        school_short_name=contact.school.short_name if contact.school else None,
        sort_order=contact.sort_order,
        last_verified_at=contact.last_verified_at,
        is_active=contact.is_active,
        updated_at=contact.updated_at,
        updated_by_email=editor.email if editor else None,
    )


def _sort_key(contact: EmergencyContact) -> tuple[int, bool, str, int, int]:
    """As the page shows them: by section, Halifax-wide rows before each school's."""
    school = contact.school.short_name if contact.school else ""
    return (
        SECTION_ORDER.index(contact.section),
        contact.school_id is not None,
        school,
        contact.sort_order,
        contact.id,
    )


def _stamp(contact: EmergencyContact, admin: User, verified: bool) -> None:
    now = utcnow()
    contact.updated_at = now
    contact.updated_by = admin.id
    if verified:
        contact.last_verified_at = now


async def list_contacts(
    db: AsyncSession,
    section: EmergencySection | None = None,
    school_id: int | None = None,
) -> list[EmergencyContactAdminOut]:
    """Every row, turned off ones included, optionally for one section or one school."""
    query = select(EmergencyContact).options(selectinload(EmergencyContact.school))
    if section is not None:
        query = query.where(EmergencyContact.section == section)
    if school_id is not None:
        query = query.where(EmergencyContact.school_id == school_id)
    contacts = sorted(await db.scalars(query), key=_sort_key)
    return [await _out(db, contact) for contact in contacts]


async def create_contact(
    db: AsyncSession, admin: User, data: EmergencyContactIn
) -> EmergencyContactAdminOut:
    """AC3: an admin typing a number in has just checked it, so it starts verified."""
    school = await _school(db, data.school_id)
    contact = EmergencyContact(
        slug=await _free_slug(db, data.name, school),
        section=data.section,
        name=data.name,
        phone=data.phone,
        school=school,
        sort_order=data.sort_order,
        is_active=True,
    )
    _stamp(contact, admin, verified=True)
    db.add(contact)
    await db.commit()
    return await _out(db, contact)


async def update_contact(
    db: AsyncSession, admin: User, contact_id: int, data: EmergencyContactIn
) -> EmergencyContactAdminOut:
    """Plain Save keeps the verified date; Save & Mark Verified (`mark_verified`) sets it now."""
    contact = await _contact(db, contact_id)
    contact.school = await _school(db, data.school_id)
    contact.section = data.section
    contact.name = data.name
    contact.phone = data.phone
    contact.sort_order = data.sort_order
    _stamp(contact, admin, verified=data.mark_verified)
    await db.commit()
    return await _out(db, contact)


async def set_contact_active(
    db: AsyncSession, admin: User, contact_id: int, is_active: bool
) -> EmergencyContactAdminOut:
    """Turned off rather than deleted, so a number can come back with its history."""
    contact = await _contact(db, contact_id)
    contact.is_active = is_active
    _stamp(contact, admin, verified=False)
    await db.commit()
    return await _out(db, contact)
