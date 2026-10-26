"""add school_id to emergency_contacts

Revision ID: c7e1a9b4d302
Revises: b9c3f7d2e815
Create Date: 2026-10-25 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'c7e1a9b4d302'
down_revision: str | None = 'b9c3f7d2e815'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # batch mode: plain ALTERs on MariaDB, table rebuild on SQLite (used by the tests)
    with op.batch_alter_table('emergency_contacts') as batch_op:
        batch_op.add_column(sa.Column('school_id', sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            op.f('fk_emergency_contacts_school_id_schools'),
            'schools',
            ['school_id'],
            ['id'],
            ondelete='CASCADE',
        )


def downgrade() -> None:
    with op.batch_alter_table('emergency_contacts') as batch_op:
        batch_op.drop_constraint(
            op.f('fk_emergency_contacts_school_id_schools'), type_='foreignkey'
        )
        batch_op.drop_column('school_id')
