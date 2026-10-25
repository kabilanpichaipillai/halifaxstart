"""add updated_at and updated_by to schools

Revision ID: d8d0d54cf4f5
Revises: a4d8e6f2b1c7
Create Date: 2026-10-23 09:43:04.688228

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'd8d0d54cf4f5'
down_revision: str | None = 'a4d8e6f2b1c7'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # batch mode: plain ALTERs on MariaDB, table rebuild on SQLite (used by the tests)
    with op.batch_alter_table('schools') as batch_op:
        batch_op.add_column(sa.Column('updated_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('updated_by', sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            op.f('fk_schools_updated_by_users'),
            'users',
            ['updated_by'],
            ['id'],
            ondelete='SET NULL',
        )


def downgrade() -> None:
    with op.batch_alter_table('schools') as batch_op:
        batch_op.drop_constraint(
            op.f('fk_schools_updated_by_users'), type_='foreignkey'
        )
        batch_op.drop_column('updated_by')
        batch_op.drop_column('updated_at')