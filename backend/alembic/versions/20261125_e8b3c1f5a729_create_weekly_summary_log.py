"""create weekly_summary_log

Revision ID: e8b3c1f5a729
Revises: d2f6a8c4b357
Create Date: 2026-11-25 21:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'e8b3c1f5a729'
down_revision: str | None = 'd2f6a8c4b357'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('weekly_summary_log',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('week_of', sa.Date(), nullable=False),
    sa.Column('sent_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_weekly_summary_log_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_weekly_summary_log')),
    sa.UniqueConstraint('user_id', 'week_of', name=op.f('uq_weekly_summary_log_user_id'))
    )


def downgrade() -> None:
    # Drop the table only: InnoDB refuses to drop an index a foreign key still needs.
    op.drop_table('weekly_summary_log')
