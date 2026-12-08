"""create_gold_layer_tables

Revision ID: e5f6a1b2c3d4
Revises: d4e5f6a1b2c3
Create Date: 2026-11-15 22:15:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e5f6a1b2c3d4"
down_revision: str | Sequence[str] | None = "d4e5f6a1b2c3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade database schema with Milestone 7 Gold layer tables."""
    # 1. Create gold_watermarks table
    op.create_table(
        "gold_watermarks",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column(
            "source_id",
            sa.Integer(),
            sa.ForeignKey("data_sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "last_processed_silver_id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "last_event_time",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
        sa.Column(
            "records_processed_total",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_id", name="uq_gold_watermarks_source_id"),
    )
    op.create_index(
        "ix_gold_watermarks_source_id",
        "gold_watermarks",
        ["source_id"],
        unique=True,
    )

    # 2. Create gold_processing_runs table
    op.create_table(
        "gold_processing_runs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("run_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "source_id",
            sa.Integer(),
            sa.ForeignKey("data_sources.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("ingestion_batches.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "records_considered",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "records_inserted",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "records_updated",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "records_skipped",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "records_failed",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "watermark_before",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            nullable=True,
        ),
        sa.Column(
            "watermark_after",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            nullable=True,
        ),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("run_id", name="uq_gold_processing_runs_run_id"),
    )
    op.create_index(
        "ix_gold_processing_runs_run_id",
        "gold_processing_runs",
        ["run_id"],
        unique=True,
    )
    op.create_index(
        "ix_gold_processing_runs_source_id",
        "gold_processing_runs",
        ["source_id"],
    )
    op.create_index(
        "ix_gold_processing_runs_batch_id",
        "gold_processing_runs",
        ["batch_id"],
    )

    # 3. Create gold_inventory_items table
    op.create_table(
        "gold_inventory_items",
        sa.Column(
            "id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column(
            "source_id",
            sa.Integer(),
            sa.ForeignKey("data_sources.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("warehouse", sa.String(length=100), nullable=False),
        sa.Column("sku", sa.String(length=100), nullable=False),
        sa.Column("product_name", sa.String(length=255), nullable=True),
        sa.Column(
            "available_quantity",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "unit_price",
            sa.Float(),
            nullable=False,
            server_default="0.0",
        ),
        sa.Column(
            "total_value",
            sa.Float(),
            nullable=False,
            server_default="0.0",
        ),
        sa.Column(
            "last_silver_record_id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            sa.ForeignKey("silver_records.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "last_updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "source_id",
            "warehouse",
            "sku",
            name="uq_gold_inventory_source_warehouse_sku",
        ),
        sa.CheckConstraint(
            "available_quantity >= 0",
            name="ck_gold_inventory_qty_non_negative",
        ),
    )
    op.create_index(
        "ix_gold_inventory_items_source_id",
        "gold_inventory_items",
        ["source_id"],
    )
    op.create_index(
        "ix_gold_inventory_items_warehouse",
        "gold_inventory_items",
        ["warehouse"],
    )
    op.create_index(
        "ix_gold_inventory_items_sku",
        "gold_inventory_items",
        ["sku"],
    )
    op.create_index(
        "ix_gold_inventory_items_last_silver_record_id",
        "gold_inventory_items",
        ["last_silver_record_id"],
    )
    op.create_index(
        "ix_gold_inventory_items_batch_id",
        "gold_inventory_items",
        ["batch_id"],
    )

    # 4. Create gold_supplier_performance table
    op.create_table(
        "gold_supplier_performance",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column(
            "source_id",
            sa.Integer(),
            sa.ForeignKey("data_sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_name", sa.String(length=255), nullable=False),
        sa.Column(
            "total_records",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "valid_records",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "rejected_records",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "quality_pass_rate",
            sa.Float(),
            nullable=False,
            server_default="0.0",
        ),
        sa.Column(
            "last_processed_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "source_id", name="uq_gold_supplier_performance_source_id"
        ),
    )
    op.create_index(
        "ix_gold_supplier_performance_source_id",
        "gold_supplier_performance",
        ["source_id"],
        unique=True,
    )

    # 5. Create gold_sales_summary table
    op.create_table(
        "gold_sales_summary",
        sa.Column(
            "id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column(
            "source_id",
            sa.Integer(),
            sa.ForeignKey("data_sources.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("sku", sa.String(length=100), nullable=False),
        sa.Column("product_name", sa.String(length=255), nullable=True),
        sa.Column(
            "total_quantity",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "total_revenue",
            sa.Float(),
            nullable=False,
            server_default="0.0",
        ),
        sa.Column(
            "transaction_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "avg_unit_price",
            sa.Float(),
            nullable=False,
            server_default="0.0",
        ),
        sa.Column(
            "last_transaction_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "source_id", "sku", name="uq_gold_sales_source_sku"
        ),
    )
    op.create_index(
        "ix_gold_sales_summary_source_id",
        "gold_sales_summary",
        ["source_id"],
    )
    op.create_index(
        "ix_gold_sales_summary_sku",
        "gold_sales_summary",
        ["sku"],
    )


def downgrade() -> None:
    """Downgrade schema removing Milestone 7 Gold layer tables in reverse order."""
    op.drop_table("gold_sales_summary")
    op.drop_table("gold_supplier_performance")
    op.drop_table("gold_inventory_items")
    op.drop_table("gold_processing_runs")
    op.drop_table("gold_watermarks")
