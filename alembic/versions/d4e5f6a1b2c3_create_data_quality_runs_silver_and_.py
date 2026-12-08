"""create_data_quality_runs_silver_and_rejected_records

Revision ID: d4e5f6a1b2c3
Revises: 1cb7412fca9d
Create Date: 2026-11-15 12:47:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d4e5f6a1b2c3"
down_revision: str | Sequence[str] | None = "1cb7412fca9d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema with Milestone 6 tables and validation_config column."""
    # 1. Add validation_config column to data_sources
    op.add_column(
        "data_sources",
        sa.Column(
            "validation_config",
            sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
            nullable=True,
        ),
    )

    # 2. Create data_quality_runs table
    op.create_table(
        "data_quality_runs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("run_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "records_examined",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "records_valid",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "records_rejected",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column(
            "summary",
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
        sa.PrimaryKeyConstraint("id", name="pk_data_quality_runs"),
        sa.CheckConstraint(
            "status IN ('running', 'succeeded', 'failed')",
            name="ck_data_quality_runs_status",
        ),
        sa.CheckConstraint(
            "records_examined >= 0 AND records_valid >= 0 AND "
            "records_rejected >= 0",
            name="ck_data_quality_runs_counts_non_negative",
        ),
        sa.CheckConstraint(
            "("
            "(status = 'running' AND completed_at IS NULL "
            "AND error_message IS NULL) OR "
            "(status = 'succeeded' AND completed_at IS NOT NULL "
            "AND error_message IS NULL "
            "AND records_examined = records_valid + records_rejected) OR "
            "(status = 'failed' AND completed_at IS NOT NULL "
            "AND error_message IS NOT NULL)"
            ")",
            name="ck_data_quality_runs_lifecycle",
        ),
    )
    op.create_index(
        "ix_data_quality_runs_run_id",
        "data_quality_runs",
        ["run_id"],
        unique=True,
    )
    op.create_index(
        "ix_data_quality_runs_batch_id",
        "data_quality_runs",
        ["batch_id"],
        unique=False,
    )
    op.create_index(
        "ix_data_quality_runs_status",
        "data_quality_runs",
        ["status"],
        unique=False,
    )
    op.create_index(
        "uq_data_quality_runs_active_batch",
        "data_quality_runs",
        ["batch_id"],
        unique=True,
        postgresql_where=sa.text("status = 'running'"),
        sqlite_where=sa.text("status = 'running'"),
    )
    op.create_index(
        "uq_data_quality_runs_succeeded_batch",
        "data_quality_runs",
        ["batch_id"],
        unique=True,
        postgresql_where=sa.text("status = 'succeeded'"),
        sqlite_where=sa.text("status = 'succeeded'"),
    )

    # 3. Create silver_records table
    op.create_table(
        "silver_records",
        sa.Column(
            "id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column(
            "run_id",
            sa.Integer(),
            sa.ForeignKey("data_quality_runs.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "bronze_record_id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            sa.ForeignKey("bronze_records.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("record_index", sa.Integer(), nullable=False),
        sa.Column(
            "standardized_data",
            sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_silver_records"),
        sa.CheckConstraint(
            "record_index >= 0",
            name="ck_silver_records_record_index_non_negative",
        ),
        sa.UniqueConstraint(
            "batch_id",
            "record_index",
            name="uq_silver_records_batch_record_index",
        ),
        sa.UniqueConstraint(
            "bronze_record_id",
            name="uq_silver_records_bronze_record_id",
        ),
    )
    op.create_index(
        "ix_silver_records_run_id",
        "silver_records",
        ["run_id"],
        unique=False,
    )
    op.create_index(
        "ix_silver_records_batch_id",
        "silver_records",
        ["batch_id"],
        unique=False,
    )
    op.create_index(
        "ix_silver_records_bronze_record_id",
        "silver_records",
        ["bronze_record_id"],
        unique=True,
    )
    op.create_index(
        "ix_silver_records_created_at",
        "silver_records",
        ["created_at"],
        unique=False,
    )

    # 4. Create rejected_records table
    op.create_table(
        "rejected_records",
        sa.Column(
            "id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column(
            "run_id",
            sa.Integer(),
            sa.ForeignKey("data_quality_runs.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "bronze_record_id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            sa.ForeignKey("bronze_records.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("record_index", sa.Integer(), nullable=False),
        sa.Column(
            "rejection_reasons",
            sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "rejected_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_rejected_records"),
        sa.CheckConstraint(
            "record_index >= 0",
            name="ck_rejected_records_record_index_non_negative",
        ),
        sa.UniqueConstraint(
            "batch_id",
            "record_index",
            name="uq_rejected_records_batch_record_index",
        ),
        sa.UniqueConstraint(
            "bronze_record_id",
            name="uq_rejected_records_bronze_record_id",
        ),
    )
    op.create_index(
        "ix_rejected_records_run_id",
        "rejected_records",
        ["run_id"],
        unique=False,
    )
    op.create_index(
        "ix_rejected_records_batch_id",
        "rejected_records",
        ["batch_id"],
        unique=False,
    )
    op.create_index(
        "ix_rejected_records_bronze_record_id",
        "rejected_records",
        ["bronze_record_id"],
        unique=True,
    )
    op.create_index(
        "ix_rejected_records_rejected_at",
        "rejected_records",
        ["rejected_at"],
        unique=False,
    )

    # 5. Database triggers enforcing cross-table mutual exclusivity
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            """
            CREATE OR REPLACE FUNCTION check_silver_rejected_exclusivity()
            RETURNS TRIGGER AS $$
            BEGIN
                IF TG_TABLE_NAME = 'silver_records' THEN
                    IF EXISTS (
                        SELECT 1 FROM rejected_records
                        WHERE bronze_record_id = NEW.bronze_record_id
                    ) THEN
                        RAISE EXCEPTION
                            'Bronze record % already exists in rejected_records',
                            NEW.bronze_record_id;
                    END IF;
                ELSIF TG_TABLE_NAME = 'rejected_records' THEN
                    IF EXISTS (
                        SELECT 1 FROM silver_records
                        WHERE bronze_record_id = NEW.bronze_record_id
                    ) THEN
                        RAISE EXCEPTION
                            'Bronze record % already exists in silver_records',
                            NEW.bronze_record_id;
                    END IF;
                END IF;
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
            """
        )
        op.execute(
            """
            CREATE OR REPLACE TRIGGER trg_silver_no_rejected
            BEFORE INSERT ON silver_records
            FOR EACH ROW
            EXECUTE FUNCTION check_silver_rejected_exclusivity();
            """
        )
        op.execute(
            """
            CREATE OR REPLACE TRIGGER trg_rejected_no_silver
            BEFORE INSERT ON rejected_records
            FOR EACH ROW
            EXECUTE FUNCTION check_silver_rejected_exclusivity();
            """
        )
    elif bind.dialect.name == "sqlite":
        op.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_silver_no_rejected
            BEFORE INSERT ON silver_records
            FOR EACH ROW
            BEGIN
                SELECT RAISE(ABORT, 'Bronze record already exists in rejected_records')
                WHERE EXISTS (
                    SELECT 1 FROM rejected_records
                    WHERE bronze_record_id = NEW.bronze_record_id
                );
            END;
            """
        )
        op.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_rejected_no_silver
            BEFORE INSERT ON rejected_records
            FOR EACH ROW
            BEGIN
                SELECT RAISE(ABORT, 'Bronze record already exists in silver_records')
                WHERE EXISTS (
                    SELECT 1 FROM silver_records
                    WHERE bronze_record_id = NEW.bronze_record_id
                );
            END;
            """
        )


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS trg_silver_no_rejected ON silver_records;")
        op.execute("DROP TRIGGER IF EXISTS trg_rejected_no_silver ON rejected_records;")
        op.execute("DROP FUNCTION IF EXISTS check_silver_rejected_exclusivity();")
    elif bind.dialect.name == "sqlite":
        op.execute("DROP TRIGGER IF EXISTS trg_silver_no_rejected;")
        op.execute("DROP TRIGGER IF EXISTS trg_rejected_no_silver;")

    op.drop_table("rejected_records")
    op.drop_table("silver_records")
    op.drop_table("data_quality_runs")
    op.drop_column("data_sources", "validation_config")
