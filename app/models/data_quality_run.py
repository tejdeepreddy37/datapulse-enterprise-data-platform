import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.ingestion_batch import IngestionBatch
    from app.models.rejected_record import RejectedRecord
    from app.models.silver_record import SilverRecord


class DataQualityRun(Base):
    """Represents a discrete data quality validation run against an IngestionBatch."""

    __tablename__ = "data_quality_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[uuid.UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        unique=True,
        nullable=False,
        index=True,
        default=uuid.uuid4,
    )
    batch_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    records_examined: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_valid: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_rejected: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary: Mapped[dict[str, Any]] = mapped_column(
        sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
        nullable=False,
        default=dict,
        server_default=sa.text("'{}'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Relationships with passive deletes to respect ON DELETE RESTRICT
    batch: Mapped["IngestionBatch"] = relationship(
        "IngestionBatch", back_populates="quality_runs"
    )
    silver_records: Mapped[list["SilverRecord"]] = relationship(
        "SilverRecord",
        back_populates="quality_run",
        passive_deletes=True,
    )
    rejected_records: Mapped[list["RejectedRecord"]] = relationship(
        "RejectedRecord",
        back_populates="quality_run",
        passive_deletes=True,
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('running', 'succeeded', 'failed')",
            name="ck_data_quality_runs_status",
        ),
        CheckConstraint(
            "records_examined >= 0 AND records_valid >= 0 AND records_rejected >= 0",
            name="ck_data_quality_runs_counts_non_negative",
        ),
        CheckConstraint(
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
        sa.Index(
            "uq_data_quality_runs_active_batch",
            "batch_id",
            unique=True,
            postgresql_where=sa.text("status = 'running'"),
            sqlite_where=sa.text("status = 'running'"),
        ),
        sa.Index(
            "uq_data_quality_runs_succeeded_batch",
            "batch_id",
            unique=True,
            postgresql_where=sa.text("status = 'succeeded'"),
            sqlite_where=sa.text("status = 'succeeded'"),
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<DataQualityRun(id={self.id}, run_id={self.run_id}, "
            f"batch_id={self.batch_id}, status='{self.status}', "
            f"examined={self.records_examined}, valid={self.records_valid}, "
            f"rejected={self.records_rejected})>"
        )
