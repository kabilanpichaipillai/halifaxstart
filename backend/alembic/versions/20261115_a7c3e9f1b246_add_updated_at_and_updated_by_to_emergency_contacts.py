"""add updated_at and updated_by to emergency_contacts

Revision ID: a7c3e9f1b246
Revises: b8e4f2a6c913
Create Date: 2026-11-15 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'a7c3e9f1b246'
down_revision: str | None = 'b8e4f2a6c913'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # batch mode: plain ALTERs on MariaDB, table rebuild on SQLite (used by the tests)
    with op.batch_alter_table('emergency_contacts') as batch_op:
        batch_op.add_column(sa.Column('updated_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('updated_by', sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            op.f('fk_emergency_contacts_updated_by_users'),
            'users',
            ['updated_by'],
            ['id'],
            ondelete='SET NULL',
        )


def downgrade() -> None:
    with op.batch_alter_table('emergency_contacts') as batch_op:
        batch_op.drop_constraint(
            op.f('fk_emergency_contacts_updated_by_users'), type_='foreignkey'
        )
        batch_op.drop_column('updated_by')
        batch_op.drop_column('updated_at')
