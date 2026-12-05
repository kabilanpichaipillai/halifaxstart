# #177: the admin lists show who last saved each row. One query for it, instead of each admin
# service writing the same outer join to users.

from sqlalchemy import Select, select

from app.models.user import User


def with_editor_email(model: type) -> Select:
    """Each row with the email of the admin who last saved it, or None."""
    return select(model, User.email).outerjoin(User, model.updated_by == User.id)
