"""create_gold_sales_contributions_table

Revision ID: f6a1b2c3d4e5
Revises: e5f6a1b2c3d4
Create Date: 2026-11-21 13:45:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f6a1b2c3d4e5"
down_revision: str | Sequence[str] | None = "e5f6a1b2c3d4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade database schema with Gold sales contribution idempotency table."""
    op.create_table(
        "gold_sales_contributions",
        sa.Column(
            "id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column(
            "silver_record_id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            sa.ForeignKey("silver_records.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "summary_id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            sa.ForeignKey("gold_sales_summary.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "source_id",
            sa.Integer(),
            sa.ForeignKey("data_sources.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("sku", sa.String(length=100), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("revenue", sa.Float(), nullable=False),
        sa.Column("unit_price", sa.Float(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_gold_sales_contributions"),
        sa.UniqueConstraint(
            "silver_record_id",
            name="uq_gold_sales_contrib_silver_id",
        ),
    )
    op.create_index(
        "ix_gold_sales_contrib_silver_id",
        "gold_sales_contributions",
        ["silver_record_id"],
        unique=True,
    )
    op.create_index(
        "ix_gold_sales_contrib_summary_id",
        "gold_sales_contributions",
        ["summary_id"],
        unique=False,
    )
    op.create_index(
        "ix_gold_sales_contrib_source_id",
        "gold_sales_contributions",
        ["source_id"],
        unique=False,
    )
    op.create_index(
        "ix_gold_sales_contrib_batch_id",
        "gold_sales_contributions",
        ["batch_id"],
        unique=False,
    )
    op.create_index(
        "ix_gold_sales_contrib_sku",
        "gold_sales_contributions",
        ["sku"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade database schema removing Gold sales contribution table."""
    op.drop_index("ix_gold_sales_contrib_sku", table_name="gold_sales_contributions")
    op.drop_index(
        "ix_gold_sales_contrib_batch_id", table_name="gold_sales_contributions"
    )
    op.drop_index(
        "ix_gold_sales_contrib_source_id", table_name="gold_sales_contributions"
    )
    op.drop_index(
        "ix_gold_sales_contrib_summary_id", table_name="gold_sales_contributions"
    )
    op.drop_index(
        "ix_gold_sales_contrib_silver_id", table_name="gold_sales_contributions"
    )
    op.drop_table("gold_sales_contributions")
