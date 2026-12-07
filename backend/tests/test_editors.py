"""#177: one query for "each row with the email of the admin who last saved it", which the admin
lists (schools, organisations, places, consulates, tasks) all need, and one way to turn a saved row
into the admin view of it instead of copying every column by hand."""

from dataclasses import dataclass

import pytest
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import School, User
from app.services.editors import admin_view, with_editor_email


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


class Row(BaseModel):
    id: int
    name: str
    updated_by_email: str | None


@dataclass
class Saved:
    id: int = 1
    name: str = "Dalhousie University"
    notes: str = "a column the view leaves out"


def test_an_admin_view_is_filled_from_the_rows_columns_of_the_same_name() -> None:
    assert admin_view(Row, Saved(), updated_by_email="admin@dal.ca") == Row(
        id=1, name="Dalhousie University", updated_by_email="admin@dal.ca"
    )


def test_a_given_field_replaces_the_column() -> None:
    assert admin_view(Row, Saved(), name="DAL", updated_by_email=None).name == "DAL"


def test_a_field_neither_on_the_row_nor_given_is_an_error() -> None:
    with pytest.raises(AttributeError):
        admin_view(Row, Saved())
