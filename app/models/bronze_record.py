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
    from app.models.ingestion_batch import IngestionBatch
    from app.models.rejected_record import RejectedRecord
    from app.models.silver_record import SilverRecord


class BronzeRecord(Base):
    """Represents a single raw extracted source record in the Bronze layer."""

    __tablename__ = "bronze_records"

    # BigInteger primary key with SQLite 32-bit Integer fallback for autoincrement
    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    batch_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    record_index: Mapped[int] = mapped_column(Integer, nullable=False)
    raw_data: Mapped[dict[str, Any]] = mapped_column(
        sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
        nullable=False,
    )
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )

    # Relational navigation to batch (and through batch to source)
    batch: Mapped["IngestionBatch"] = relationship(
        "IngestionBatch", back_populates="records"
    )
    silver_record: Mapped["SilverRecord | None"] = relationship(
        "SilverRecord",
        back_populates="bronze_record",
        uselist=False,
        passive_deletes=True,
    )
    rejected_record: Mapped["RejectedRecord | None"] = relationship(
        "RejectedRecord",
        back_populates="bronze_record",
        uselist=False,
        passive_deletes=True,
    )

    __table_args__ = (
        CheckConstraint(
            "record_index >= 0",
            name="ck_bronze_records_record_index_non_negative",
        ),
        UniqueConstraint(
            "batch_id",
            "record_index",
            name="uq_bronze_records_batch_record_index",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<BronzeRecord(id={self.id}, batch_id={self.batch_id}, "
            f"record_index={self.record_index})>"
        )
