"""create_ingestion_batches_and_bronze_records

Revision ID: 1cb7412fca9d
Revises: 5104853c9ceb
Create Date: 2026-11-15 08:34:50.038723

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "1cb7412fca9d"
down_revision: str | Sequence[str] | None = "5104853c9ceb"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "ingestion_batches",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("batch_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "source_id",
            sa.Integer(),
            sa.ForeignKey("data_sources.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "records_received",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "records_stored",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "bytes_received",
            sa.BigInteger(),
            nullable=False,
            server_default="0",
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column(
            "metadata",
            sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "status IN ('running', 'succeeded', 'failed')",
            name="ck_ingestion_batches_status",
        ),
        sa.CheckConstraint(
            "records_received >= 0",
            name="ck_ingestion_batches_records_received_non_negative",
        ),
        sa.CheckConstraint(
            "records_stored >= 0",
            name="ck_ingestion_batches_records_stored_non_negative",
        ),
        sa.CheckConstraint(
            "bytes_received >= 0",
            name="ck_ingestion_batches_bytes_received_non_negative",
        ),
        sa.CheckConstraint(
            "("
            "(status = 'running' AND completed_at IS NULL "
            "AND error_message IS NULL AND records_stored = 0) OR "
            "(status = 'succeeded' AND completed_at IS NOT NULL "
            "AND error_message IS NULL AND records_received = records_stored) OR "
            "(status = 'failed' AND completed_at IS NOT NULL "
            "AND error_message IS NOT NULL AND records_stored = 0)"
            ")",
            name="ck_ingestion_batches_lifecycle",
        ),
    )
    op.create_index(
        "ix_ingestion_batches_batch_id",
        "ingestion_batches",
        ["batch_id"],
        unique=True,
    )
    op.create_index(
        "ix_ingestion_batches_source_id",
        "ingestion_batches",
        ["source_id"],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_batches_status",
        "ingestion_batches",
        ["status"],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_batches_created_at",
        "ingestion_batches",
        [sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_batches_source_created",
        "ingestion_batches",
        ["source_id", sa.text("created_at DESC")],
        unique=False,
    )

    op.create_table(
        "bronze_records",
        sa.Column(
            "id",
            sa.BigInteger().with_variant(sa.Integer, "sqlite"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("record_index", sa.Integer(), nullable=False),
        sa.Column(
            "raw_data",
            sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "ingested_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "record_index >= 0",
            name="ck_bronze_records_record_index_non_negative",
        ),
        sa.UniqueConstraint(
            "batch_id",
            "record_index",
            name="uq_bronze_records_batch_record_index",
        ),
    )
    op.create_index(
        "ix_bronze_records_batch_id",
        "bronze_records",
        ["batch_id"],
        unique=False,
    )
    op.create_index(
        "ix_bronze_records_ingested_at",
        "bronze_records",
        [sa.text("ingested_at DESC")],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_bronze_records_ingested_at", table_name="bronze_records")
    op.drop_index("ix_bronze_records_batch_id", table_name="bronze_records")
    op.drop_table("bronze_records")
    op.drop_index(
        "ix_ingestion_batches_source_created", table_name="ingestion_batches"
    )
    op.drop_index(
        "ix_ingestion_batches_created_at", table_name="ingestion_batches"
    )
    op.drop_index("ix_ingestion_batches_status", table_name="ingestion_batches")
    op.drop_index(
        "ix_ingestion_batches_source_id", table_name="ingestion_batches"
    )
    op.drop_index(
        "ix_ingestion_batches_batch_id", table_name="ingestion_batches"
    )
    op.drop_table("ingestion_batches")
