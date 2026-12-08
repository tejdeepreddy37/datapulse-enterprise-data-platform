from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.bronze_record import BronzeRecord
    from app.models.data_quality_run import DataQualityRun
    from app.models.ingestion_batch import IngestionBatch


class RejectedRecord(Base):
    """Represents an invalid record routed to the rejected records store."""

    __tablename__ = "rejected_records"

    # BigInteger primary key with SQLite 32-bit Integer fallback for autoincrement
    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    run_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("data_quality_runs.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    batch_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    bronze_record_id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("bronze_records.id", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
        index=True,
    )
    record_index: Mapped[int] = mapped_column(Integer, nullable=False)
    rejection_reasons: Mapped[list[dict[str, Any]]] = mapped_column(
        sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
        nullable=False,
    )
    rejected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )

    # Relational navigation
    quality_run: Mapped["DataQualityRun"] = relationship(
        "DataQualityRun", back_populates="rejected_records"
    )
    batch: Mapped["IngestionBatch"] = relationship(
        "IngestionBatch", back_populates="rejected_records"
    )
    bronze_record: Mapped["BronzeRecord"] = relationship(
        "BronzeRecord", back_populates="rejected_record"
    )

    __table_args__ = (
        CheckConstraint(
            "record_index >= 0",
            name="ck_rejected_records_record_index_non_negative",
        ),
        UniqueConstraint(
            "batch_id",
            "record_index",
            name="uq_rejected_records_batch_record_index",
        ),
        UniqueConstraint(
            "bronze_record_id",
            name="uq_rejected_records_bronze_record_id",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<RejectedRecord(id={self.id}, batch_id={self.batch_id}, "
            f"bronze_id={self.bronze_record_id}, index={self.record_index})>"
        )
