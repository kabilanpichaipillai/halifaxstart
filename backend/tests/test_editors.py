"""#177: one query for "each row with the email of the admin who last saved it", which the admin
lists (schools, organisations, places, consulates, tasks) all need."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import School, User
from app.services.editors import with_editor_email


async def test_each_row_comes_with_its_editors_email_or_none(db: AsyncSession) -> None:
    admin = User(email="admin@dal.ca", is_admin=True)
    db.add(admin)
    await db.flush()
    db.add_all(
        [
            School(name="Dalhousie University", short_name="DAL", updated_by=admin.id),
            School(name="Saint Mary's University", short_name="SMU"),
        ]
    )
    await db.commit()

    rows = (await db.execute(with_editor_email(School).order_by(School.name))).all()

    assert [(school.short_name, email) for school, email in rows] == [
        ("DAL", "admin@dal.ca"),
        ("SMU", None),
    ]
