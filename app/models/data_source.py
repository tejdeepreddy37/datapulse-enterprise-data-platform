from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy import Boolean, DateTime, Integer, String, func
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.ingestion_batch import IngestionBatch


class DataSource(Base):
    """Foundational data source entity representing an external integration endpoint."""

    __tablename__ = "data_sources"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    source_type: Mapped[str] = mapped_column(String(100), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    validation_config: Mapped[dict[str, Any] | None] = mapped_column(
        sa.JSON().with_variant(postgresql.JSONB, "postgresql"),
        nullable=True,
        default=None,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Passive deletes delegates cascade protection to database ON DELETE RESTRICT
    batches: Mapped[list["IngestionBatch"]] = relationship(
        "IngestionBatch",
        back_populates="source",
        passive_deletes=True,
    )

    def __repr__(self) -> str:
        return (
            f"<DataSource(id={self.id}, name='{self.name}', "
            f"source_type='{self.source_type}', is_active={self.is_active})>"
        )
