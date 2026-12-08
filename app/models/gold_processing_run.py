"""SQLAlchemy model for Gold layer incremental processing run metadata."""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.data_source import DataSource
    from app.models.ingestion_batch import IngestionBatch


class GoldProcessingRun(Base):
    """Execution telemetry and tracking for incremental Gold layer processing runs."""

    __tablename__ = "gold_processing_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        unique=True,
        nullable=False,
        index=True,
        default=uuid.uuid4,
    )
    source_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("data_sources.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    batch_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("ingestion_batches.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="running",
    )
    records_considered: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    records_inserted: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    records_updated: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    records_skipped: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    records_failed: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    watermark_before: Mapped[int | None] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        nullable=True,
    )
    watermark_after: Mapped[int | None] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        nullable=True,
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    # Relational navigation
    source: Mapped["DataSource | None"] = relationship("DataSource")
    batch: Mapped["IngestionBatch | None"] = relationship("IngestionBatch")

    def __repr__(self) -> str:
        return (
            f"<GoldProcessingRun(run_id={self.run_id}, status={self.status}, "
            f"considered={self.records_considered}, inserted={self.records_inserted}, "
            f"updated={self.records_updated})>"
        )
