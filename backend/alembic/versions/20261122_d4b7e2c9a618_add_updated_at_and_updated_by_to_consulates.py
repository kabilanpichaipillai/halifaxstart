"""add updated_at and updated_by to consulates

Revision ID: d4b7e2c9a618
Revises: a7c3e9d1b406
Create Date: 2026-11-22 21:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d4b7e2c9a618"
down_revision: str | None = "a7c3e9d1b406"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # batch mode: plain ALTERs on MariaDB, table rebuild on SQLite (used by the tests)
    with op.batch_alter_table("consulates") as batch_op:
        batch_op.add_column(sa.Column("updated_at", sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column("updated_by", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            op.f("fk_consulates_updated_by_users"),
            "users",
            ["updated_by"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("consulates") as batch_op:
        batch_op.drop_constraint(op.f("fk_consulates_updated_by_users"), type_="foreignkey")
        batch_op.drop_column("updated_by")
        batch_op.drop_column("updated_at")
