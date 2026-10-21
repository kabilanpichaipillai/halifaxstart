"""create student_profiles

Revision ID: e2a7c5b19d44
Revises: 8589349b586e
Create Date: 2026-10-21 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'e2a7c5b19d44'
down_revision: str | None = '8589349b586e'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('student_profiles',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('school_id', sa.Integer(), nullable=True),
    sa.Column('program', sa.String(length=255), nullable=True),
    sa.Column('arrival_date', sa.Date(), nullable=True),
    sa.Column('home_country', sa.String(length=2), nullable=True),
    sa.Column('is_international', sa.Boolean(), nullable=True),
    sa.Column('onboarding_step', sa.String(length=20), nullable=False),
    sa.Column('onboarding_completed_at', sa.DateTime(), nullable=True),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['school_id'], ['schools.id'], name=op.f('fk_student_profiles_school_id_schools')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_student_profiles_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_student_profiles')),
    sa.UniqueConstraint('user_id', name=op.f('uq_student_profiles_user_id'))
    )
    op.create_index(op.f('ix_student_profiles_school_id'), 'student_profiles', ['school_id'], unique=False)


def downgrade() -> None:
    # Dropping the table drops its indexes; InnoDB refuses to drop the school_id index on its own
    # while the foreign key needs it.
    op.drop_table('student_profiles')
