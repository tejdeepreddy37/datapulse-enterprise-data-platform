"""SQLAlchemy model tracking Silver record contributions to Gold sales summaries.

Provides durable, database-backed idempotency ensuring no Silver record contributes
more than once to cumulative sales metrics.
"""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.data_source import DataSource
    from app.models.gold_sales_summary import GoldSalesSummary
    from app.models.ingestion_batch import IngestionBatch
    from app.models.silver_record import SilverRecord


class GoldSalesContribution(Base):
    """Ledger recording each Silver record's contribution to Gold sales aggregates."""

    __tablename__ = "gold_sales_contributions"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    silver_record_id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("silver_records.id", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
        index=True,
    )
    summary_id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("gold_sales_summary.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    source_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("data_sources.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    batch_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    sku: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True,
    )
    quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    revenue: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )
    unit_price: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Relational navigation
    silver_record: Mapped["SilverRecord"] = relationship("SilverRecord")
    summary: Mapped["GoldSalesSummary"] = relationship("GoldSalesSummary")
    source: Mapped["DataSource"] = relationship("DataSource")
    batch: Mapped["IngestionBatch"] = relationship("IngestionBatch")

    __table_args__ = (
        UniqueConstraint(
            "silver_record_id",
            name="uq_gold_sales_contrib_silver_id",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<GoldSalesContribution(id={self.id}, silver_id={self.silver_record_id}, "
            f"sku='{self.sku}', qty={self.quantity}, rev={self.revenue})>"
        )
