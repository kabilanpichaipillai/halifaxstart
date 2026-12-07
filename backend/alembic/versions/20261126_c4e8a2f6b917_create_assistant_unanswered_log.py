"""create assistant_unanswered_log

Revision ID: c4e8a2f6b917
Revises: b5e2f8a4d613
Create Date: 2026-11-26 18:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'c4e8a2f6b917'
down_revision: str | None = 'b5e2f8a4d613'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('assistant_unanswered_log',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('question_text', sa.Text(), nullable=False),
    sa.Column('normalized_query', sa.String(length=500), nullable=False),
    sa.Column('student_type', sa.String(length=20), nullable=False),
    sa.Column('occurrence_count', sa.Integer(), nullable=False),
    sa.Column('last_asked_at', sa.DateTime(), nullable=False),
    sa.Column('is_addressed', sa.Boolean(), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_assistant_unanswered_log')),
    sa.UniqueConstraint('normalized_query', 'student_type', name=op.f('uq_assistant_unanswered_log_normalized_query'))
    )


def downgrade() -> None:
    op.drop_table('assistant_unanswered_log')
