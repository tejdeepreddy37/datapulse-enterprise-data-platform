from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.data_source import DataSource


class DataSourceRepository:
    """Repository encapsulating persistence operations for the DataSource entity.

    Note: Repositories must not commit or roll back transactions. Transactional
    boundaries and commit/rollback decisions belong strictly to the service layer.
    """

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, source: DataSource) -> DataSource:
        """Adds a new DataSource entity to the current database session."""
        self.db.add(source)
        self.db.flush()
        return source

    def get_by_id(self, source_id: int) -> DataSource | None:
        """Retrieves a DataSource entity by primary key ID."""
        return self.db.get(DataSource, source_id)

    def list(
        self,
        skip: int = 0,
        limit: int = 100,
        is_active: bool | None = None,
    ) -> list[DataSource]:
        """Queries data sources with optional active-status filter and pagination."""
        stmt = select(DataSource)
        if is_active is not None:
            stmt = stmt.where(DataSource.is_active == is_active)
        stmt = stmt.order_by(DataSource.id.asc()).offset(skip).limit(limit)
        return list(self.db.scalars(stmt).all())

    def update(
        self,
        source: DataSource,
        update_data: dict[str, Any],
    ) -> DataSource:
        """Applies attribute updates to an existing DataSource entity."""
        for field, value in update_data.items():
            if hasattr(source, field):
                setattr(source, field, value)
        self.db.flush()
        return source
