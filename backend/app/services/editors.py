# #177: the admin lists show who last saved each row. One query for it, instead of each admin
# service writing the same outer join to users, and one way to turn a saved row into its admin view.

from typing import Any, TypeVar

from pydantic import BaseModel
from sqlalchemy import Select, select

from app.models.user import User

View = TypeVar("View", bound=BaseModel)


def with_editor_email(model: type) -> Select:
    """Each row with the email of the admin who last saved it, or None."""
    return select(model, User.email).outerjoin(User, model.updated_by == User.id)


def admin_view(schema: type[View], row: object, **fields: Any) -> View:
    """The schema filled from the row's columns of the same name; `fields` gives the rest."""
    # A field that is neither a column nor given is an AttributeError, so none is missed.
    columns = {name: getattr(row, name) for name in schema.model_fields.keys() - fields.keys()}
    return schema.model_validate(columns | fields)
