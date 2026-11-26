"""create notification_settings and reminder_log

Revision ID: d2f6a8c4b357
Revises: c5f1d9b3e724
Create Date: 2026-11-25 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'd2f6a8c4b357'
down_revision: str | None = 'c5f1d9b3e724'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('notification_settings',
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('deadline_reminders', sa.Boolean(), nullable=False),
    sa.Column('next_step_emails', sa.Boolean(), nullable=False),
    sa.Column('weekly_summary', sa.Boolean(), nullable=False),
    sa.Column('unsubscribe_token', sa.String(length=64), nullable=False),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_notification_settings_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('user_id', name=op.f('pk_notification_settings')),
    sa.UniqueConstraint('unsubscribe_token', name=op.f('uq_notification_settings_unsubscribe_token'))
    )
    op.create_table('reminder_log',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('task_id', sa.Integer(), nullable=True),
    sa.Column('personal_task_id', sa.Integer(), nullable=True),
    sa.Column('days_before', sa.Integer(), nullable=False),
    sa.Column('due_date', sa.Date(), nullable=False),
    sa.Column('sent_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['personal_task_id'], ['student_task_states.id'], name=op.f('fk_reminder_log_personal_task_id_student_task_states'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['task_id'], ['tasks.id'], name=op.f('fk_reminder_log_task_id_tasks'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_reminder_log_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_reminder_log')),
    sa.UniqueConstraint('personal_task_id', 'days_before', 'due_date', name=op.f('uq_reminder_log_personal_task_id')),
    sa.UniqueConstraint('user_id', 'task_id', 'days_before', 'due_date', name=op.f('uq_reminder_log_user_id'))
    )
    op.create_index(op.f('ix_reminder_log_task_id'), 'reminder_log', ['task_id'], unique=False)


def downgrade() -> None:
    # Drop the tables only: InnoDB refuses to drop an index a foreign key still needs.
    op.drop_table('reminder_log')
    op.drop_table('notification_settings')
