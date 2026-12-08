import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy import (
    BigInteger,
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
    from app.models.bronze_record import BronzeRecord
    from app.models.data_quality_run import DataQualityRun
    from app.models.data_source import DataSource
    from app.models.rejected_record import RejectedRecord
    from app.models.silver_record import SilverRecord


class IngestionBatch(Base):
    """Represents a discrete data ingestion execution batch."""

    __tablename__ = "ingestion_batches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    batch_id: Mapped[uuid.UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        unique=True,
        nullable=False,
        index=True,
        default=uuid.uuid4,
    )
    source_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("data_sources.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    records_received: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_stored: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    bytes_received: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Named batch_metadata in Python to avoid conflict with Base.metadata.
    # Maps to database column "metadata".
    batch_metadata: Mapped[dict[str, Any]] = mapped_column(
        "metadata",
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
    source: Mapped["DataSource"] = relationship("DataSource", back_populates="batches")
    records: Mapped[list["BronzeRecord"]] = relationship(
        "BronzeRecord",
        back_populates="batch",
        passive_deletes=True,
    )
    quality_runs: Mapped[list["DataQualityRun"]] = relationship(
        "DataQualityRun",
        back_populates="batch",
        passive_deletes=True,
    )
    silver_records: Mapped[list["SilverRecord"]] = relationship(
        "SilverRecord",
        back_populates="batch",
        passive_deletes=True,
    )
    rejected_records: Mapped[list["RejectedRecord"]] = relationship(
        "RejectedRecord",
        back_populates="batch",
        passive_deletes=True,
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('running', 'succeeded', 'failed')",
            name="ck_ingestion_batches_status",
        ),
        CheckConstraint(
            "records_received >= 0",
            name="ck_ingestion_batches_records_received_non_negative",
        ),
        CheckConstraint(
            "records_stored >= 0",
            name="ck_ingestion_batches_records_stored_non_negative",
        ),
        CheckConstraint(
            "bytes_received >= 0",
            name="ck_ingestion_batches_bytes_received_non_negative",
        ),
        CheckConstraint(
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

    def __repr__(self) -> str:
        return (
            f"<IngestionBatch(id={self.id}, batch_id={self.batch_id}, "
            f"source_id={self.source_id}, status='{self.status}', "
            f"records_stored={self.records_stored})>"
        )
