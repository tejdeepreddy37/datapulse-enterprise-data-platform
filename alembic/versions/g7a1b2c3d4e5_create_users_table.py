"""create_users_table

Revision ID: g7a1b2c3d4e5
Revises: f6a1b2c3d4e5
Create Date: 2026-11-25 12:00:00.000000

"""

import os
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op
from app.core.security import get_password_hash

# revision identifiers, used by Alembic.
revision: str = "g7a1b2c3d4e5"
down_revision: str | Sequence[str] | None = "f6a1b2c3d4e5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade database schema with users table and seed initial platform admin."""
    users_table = op.create_table(
        "users",
        sa.Column(
            "id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("hashed_password", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=255), nullable=False),
        sa.Column(
            "role",
            sa.String(length=50),
            server_default="operator",
            nullable=False,
        ),
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
    )
    op.create_index(
        op.f("ix_users_email"),
        "users",
        ["email"],
        unique=True,
    )

    # Seed initial administrator only when explicitly configured via environment
    seed_password = os.getenv("DATAPULSE_SEED_ADMIN_PASSWORD", "").strip()
    if seed_password:
        seed_email = (
            os.getenv("DATAPULSE_SEED_ADMIN_EMAIL", "admin@datapulse.io")
            .strip()
            .lower()
        )
        hashed_pwd = get_password_hash(seed_password)
        op.bulk_insert(
            users_table,
            [
                {
                    "email": seed_email,
                    "hashed_password": hashed_pwd,
                    "full_name": "Principal Architect",
                    "role": "admin",
                    "is_active": True,
                }
            ],
        )


def downgrade() -> None:
    """Downgrade database schema by dropping users table."""
    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_table("users")
