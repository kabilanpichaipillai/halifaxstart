"""auth signup: uuid user ids and email verification tokens

Revision ID: 5b1e2c7d9a40
Revises: ccc4afceaf9f
Create Date: 2026-10-16 10:00:00.000000

Sign-up (#6) needs UUID user ids (TechSpec §3) and a table for emailed verification links.
users.id changes from INT to UUID (CHAR(32) on MySQL). No endpoint created users before this
revision, so the table is expected to be empty; the migration refuses to run otherwise rather
than turn integer ids into invalid UUIDs.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '5b1e2c7d9a40'
down_revision: str | None = 'ccc4afceaf9f'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _require_empty_users() -> None:
    if op.get_context().as_sql:
        return
    count = op.get_bind().execute(sa.text("SELECT COUNT(*) FROM users")).scalar_one()
    if count:
        raise RuntimeError(
            f"users has {count} row(s); changing the id type would break them. "
            "Clear or migrate those rows first."
        )


def upgrade() -> None:
    _require_empty_users()
    with op.batch_alter_table('users') as batch_op:
        batch_op.alter_column(
            'id',
            existing_type=sa.Integer(),
            type_=sa.Uuid(),
            existing_nullable=False,
            autoincrement=False,
        )

    op.create_table('email_verification_tokens',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('token_hash', sa.String(length=64), nullable=False),
    sa.Column('expires_at', sa.DateTime(), nullable=False),
    sa.Column('used_at', sa.DateTime(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_email_verification_tokens_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_email_verification_tokens')),
    sa.UniqueConstraint('token_hash', name=op.f('uq_email_verification_tokens_token_hash'))
    )
    op.create_index(op.f('ix_email_verification_tokens_user_id'), 'email_verification_tokens', ['user_id'], unique=False)


def downgrade() -> None:
    # Dropping the table drops its index; MySQL refuses to drop an index a foreign key still uses.
    op.drop_table('email_verification_tokens')

    _require_empty_users()
    with op.batch_alter_table('users') as batch_op:
        batch_op.alter_column(
            'id',
            existing_type=sa.Uuid(),
            type_=sa.Integer(),
            existing_nullable=False,
            autoincrement=True,
        )
