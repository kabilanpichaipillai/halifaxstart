"""add student_profiles.address_encrypted

Revision ID: d6a2c8e4f173
Revises: c4e8a2f6b917
Create Date: 2026-11-29 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'd6a2c8e4f173'
down_revision: str | None = 'c4e8a2f6b917'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # #15: the optional address, as Fernet ciphertext (never plain text).
    op.add_column('student_profiles', sa.Column('address_encrypted', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('student_profiles', 'address_encrypted')
