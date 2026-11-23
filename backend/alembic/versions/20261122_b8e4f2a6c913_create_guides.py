"""create guided_applications, guide_steps and student_guide_progress

Revision ID: b8e4f2a6c913
Revises: a7c3e9d1b406
Create Date: 2026-11-22 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'b8e4f2a6c913'
down_revision: str | None = 'a7c3e9d1b406'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('guided_applications',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('slug', sa.String(length=100), nullable=False),
    sa.Column('task_id', sa.Integer(), nullable=False),
    sa.Column('title', sa.String(length=255), nullable=False),
    sa.Column('back_label', sa.String(length=255), nullable=False),
    sa.Column('finished_message', sa.String(length=255), nullable=False),
    sa.Column('finished_title', sa.String(length=255), nullable=False),
    sa.Column('finished_body', sa.JSON(), nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['task_id'], ['tasks.id'], name=op.f('fk_guided_applications_task_id_tasks'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_guided_applications')),
    sa.UniqueConstraint('slug', name=op.f('uq_guided_applications_slug')),
    sa.UniqueConstraint('task_id', name=op.f('uq_guided_applications_task_id'))
    )
    op.create_table('guide_steps',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('guide_id', sa.Integer(), nullable=False),
    sa.Column('step_number', sa.Integer(), nullable=False),
    sa.Column('step_key', sa.String(length=50), nullable=False),
    sa.Column('step_type', sa.String(length=20), nullable=False),
    sa.Column('content_payload', sa.JSON(), nullable=False),
    sa.ForeignKeyConstraint(['guide_id'], ['guided_applications.id'], name=op.f('fk_guide_steps_guide_id_guided_applications'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_guide_steps')),
    sa.UniqueConstraint('guide_id', 'step_key', name=op.f('uq_guide_steps_guide_id'))
    )
    op.create_table('student_guide_progress',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('guide_id', sa.Integer(), nullable=False),
    sa.Column('current_step', sa.String(length=50), nullable=False),
    sa.Column('responses', sa.JSON(), nullable=False),
    sa.Column('status', sa.String(length=20), nullable=False),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['guide_id'], ['guided_applications.id'], name=op.f('fk_student_guide_progress_guide_id_guided_applications'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_student_guide_progress_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_student_guide_progress')),
    sa.UniqueConstraint('user_id', 'guide_id', name=op.f('uq_student_guide_progress_user_id'))
    )


def downgrade() -> None:
    # Drop tables only: InnoDB refuses to drop an index a foreign key still needs.
    op.drop_table('student_guide_progress')
    op.drop_table('guide_steps')
    op.drop_table('guided_applications')
