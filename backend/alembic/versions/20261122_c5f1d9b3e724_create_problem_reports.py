"""create problem_reports

Revision ID: c5f1d9b3e724
Revises: b4e8c2a6d913
Create Date: 2026-11-22 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'c5f1d9b3e724'
down_revision: str | None = 'b4e8c2a6d913'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('problem_reports',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('task_id', sa.Integer(), nullable=False),
    sa.Column('reason', sa.String(length=30), nullable=False),
    sa.Column('comment', sa.String(length=1000), nullable=True),
    sa.Column('status', sa.String(length=20), nullable=False),
    sa.Column('action_taken', sa.String(length=20), nullable=True),
    sa.Column('handled_by', sa.Integer(), nullable=True),
    sa.Column('resolved_at', sa.DateTime(), nullable=True),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['handled_by'], ['users.id'], name=op.f('fk_problem_reports_handled_by_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['task_id'], ['tasks.id'], name=op.f('fk_problem_reports_task_id_tasks'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_problem_reports_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_problem_reports'))
    )
    op.create_index(op.f('ix_problem_reports_status'), 'problem_reports', ['status'], unique=False)
    op.create_index(op.f('ix_problem_reports_task_id'), 'problem_reports', ['task_id'], unique=False)
    op.create_index(op.f('ix_problem_reports_user_id'), 'problem_reports', ['user_id'], unique=False)


def downgrade() -> None:
    # Drop the table only: InnoDB refuses to drop an index a foreign key still needs.
    op.drop_table('problem_reports')
