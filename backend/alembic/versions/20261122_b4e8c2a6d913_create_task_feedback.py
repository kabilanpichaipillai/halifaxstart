"""create task_feedback

Revision ID: b4e8c2a6d913
Revises: a7c3e9f1b246
Create Date: 2026-11-22 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'b4e8c2a6d913'
down_revision: str | None = 'a7c3e9f1b246'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('task_feedback',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('task_id', sa.Integer(), nullable=False),
    sa.Column('is_helpful', sa.Boolean(), nullable=False),
    sa.Column('comment', sa.String(length=500), nullable=True),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['task_id'], ['tasks.id'], name=op.f('fk_task_feedback_task_id_tasks'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_task_feedback_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_task_feedback')),
    sa.UniqueConstraint('user_id', 'task_id', name=op.f('uq_task_feedback_user_id'))
    )
    op.create_index(op.f('ix_task_feedback_task_id'), 'task_feedback', ['task_id'], unique=False)


def downgrade() -> None:
    # Drop the table only: InnoDB refuses to drop an index a foreign key still needs.
    op.drop_table('task_feedback')
