"""SQLAlchemy model for curated Gold supplier / source performance metrics."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.data_source import DataSource


class GoldSupplierPerformance(Base):
    """Aggregated supplier and source quality metrics in the Gold analytical layer."""

    __tablename__ = "gold_supplier_performance"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("data_sources.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    source_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    total_records: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    valid_records: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    rejected_records: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    quality_pass_rate: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
    )
    last_processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relational navigation
    source: Mapped["DataSource"] = relationship("DataSource")

    def __repr__(self) -> str:
        return (
            f"<GoldSupplierPerformance(source_id={self.source_id}, "
            f"name='{self.source_name}', pass_rate={self.quality_pass_rate}%)>"
        )
