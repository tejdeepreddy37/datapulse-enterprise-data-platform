"""SQLAlchemy model for curated Gold inventory analytical items."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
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
    from app.models.ingestion_batch import IngestionBatch
    from app.models.silver_record import SilverRecord


class GoldInventoryItem(Base):
    """Curated inventory record aggregated and deduplicated in Gold."""

    __tablename__ = "gold_inventory_items"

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
    warehouse: Mapped[str] = mapped_column(
        String(100),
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
    available_quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    unit_price: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
    )
    total_value: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
    )
    last_silver_record_id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("silver_records.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    batch_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("ingestion_batches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    last_updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relational navigation
    source: Mapped["DataSource"] = relationship("DataSource")
    batch: Mapped["IngestionBatch"] = relationship("IngestionBatch")
    silver_record: Mapped["SilverRecord"] = relationship("SilverRecord")

    __table_args__ = (
        UniqueConstraint(
            "source_id",
            "warehouse",
            "sku",
            name="uq_gold_inventory_source_warehouse_sku",
        ),
        CheckConstraint(
            "available_quantity >= 0",
            name="ck_gold_inventory_qty_non_negative",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<GoldInventoryItem(id={self.id}, sku='{self.sku}', "
            f"warehouse='{self.warehouse}', qty={self.available_quantity}, "
            f"value={self.total_value})>"
        )
