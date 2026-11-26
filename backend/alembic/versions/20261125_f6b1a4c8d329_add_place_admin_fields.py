"""add place admin fields and school links

Revision ID: f6b1a4c8d329
Revises: a7c3e9f1b246, d4b7e2c9a618, e8b3c1f5a729
Create Date: 2026-11-25 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f6b1a4c8d329"
down_revision: str | Sequence[str] | None = ("a7c3e9f1b246", "d4b7e2c9a618", "e8b3c1f5a729")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_TYPES = (
    "service_canada",
    "access_nova_scotia",
    "bank",
    "clinic",
    "school_office",
    "tax_clinic",
    "campus",
    "grocery",
    "pharmacy",
    "other",
)
RENAMED_TYPES = {"government": "service_canada", "campus_office": "school_office"}


def upgrade() -> None:
    # batch mode: plain ALTERs on MariaDB, table rebuild on SQLite (used by the tests)
    with op.batch_alter_table("places") as batch_op:
        batch_op.add_column(sa.Column("notes", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("updated_at", sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column("updated_by", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            op.f("fk_places_updated_by_users"),
            "users",
            ["updated_by"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "place_schools",
        sa.Column("place_id", sa.Integer(), nullable=False),
        sa.Column("school_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["place_id"],
            ["places.id"],
            name=op.f("fk_place_schools_place_id_places"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["school_id"],
            ["schools.id"],
            name=op.f("fk_place_schools_school_id_schools"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("place_id", "school_id", name=op.f("pk_place_schools")),
    )

    # Old free-text types become one of the ten the admin screens offer.
    places = sa.table("places", sa.column("type", sa.String))
    for old, new in RENAMED_TYPES.items():
        op.execute(places.update().where(places.c.type == old).values(type=new))
    op.execute(places.update().where(places.c.type.not_in(NEW_TYPES)).values(type="other"))


def downgrade() -> None:
    op.drop_table("place_schools")
    with op.batch_alter_table("places") as batch_op:
        batch_op.drop_constraint(op.f("fk_places_updated_by_users"), type_="foreignkey")
        batch_op.drop_column("updated_by")
        batch_op.drop_column("updated_at")
        batch_op.drop_column("notes")
