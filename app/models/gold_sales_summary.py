"""SQLAlchemy model for curated Gold sales and revenue analytics."""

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


class GoldSalesSummary(Base):
    """Aggregated product sales, units sold, and revenue analytics in the Gold layer."""

    __tablename__ = "gold_sales_summary"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    source_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("data_sources.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    sku: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True,
    )
    product_name: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )
    total_quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    total_revenue: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
    )
    transaction_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    avg_unit_price: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
    )
    last_transaction_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relational navigation
    source: Mapped["DataSource"] = relationship("DataSource")

    __table_args__ = (
        UniqueConstraint(
            "source_id",
            "sku",
            name="uq_gold_sales_source_sku",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<GoldSalesSummary(id={self.id}, sku='{self.sku}', "
            f"units={self.total_quantity}, revenue={self.total_revenue})>"
        )
