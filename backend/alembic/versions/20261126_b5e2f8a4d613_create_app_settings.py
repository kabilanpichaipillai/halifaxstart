"""create app_settings

Revision ID: b5e2f8a4d613
Revises: a3d9e7b1c540
Create Date: 2026-11-26 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'b5e2f8a4d613'
down_revision: str | None = 'a3d9e7b1c540'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('app_settings',
    sa.Column('setting_key', sa.String(length=64), nullable=False),
    sa.Column('value', sa.String(length=255), nullable=False),
    sa.Column('updated_by', sa.Integer(), nullable=True),
    sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['updated_by'], ['users.id'], name=op.f('fk_app_settings_updated_by_users'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('setting_key', name=op.f('pk_app_settings'))
    )


def downgrade() -> None:
    # Drop the table only: InnoDB refuses to drop an index a foreign key still needs.
    op.drop_table('app_settings')
