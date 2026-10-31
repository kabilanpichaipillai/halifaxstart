"""create user_document_ticks

Revision ID: e5b2d8f3a614
Revises: c7e1a9b4d302
Create Date: 2026-10-25 14:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'e5b2d8f3a614'
down_revision: str | None = 'c7e1a9b4d302'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('user_document_ticks',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('task_id', sa.Integer(), nullable=False),
    sa.Column('document_name', sa.String(length=255), nullable=False),
    sa.Column('ticked_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['task_id'], ['tasks.id'], name=op.f('fk_user_document_ticks_task_id_tasks'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_user_document_ticks_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_user_document_ticks')),
    sa.UniqueConstraint('user_id', 'task_id', 'document_name', name=op.f('uq_user_document_ticks_user_id'))
    )


def downgrade() -> None:
    # Drop the table only: InnoDB refuses to drop an index a foreign key still needs.
    op.drop_table('user_document_ticks')
