import logging

from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.data_source import DataSource
from app.repositories.data_source import DataSourceRepository
from app.schemas.data_source import DataSourceCreate, DataSourceUpdate

logger = logging.getLogger(__name__)


class DataSourceService:
    """Service layer managing business logic and transaction boundaries."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repository = DataSourceRepository(db)

    def create_source(self, data: DataSourceCreate) -> DataSource:
        """Creates a new data source, defaulting to active."""
        source = DataSource(
            name=data.name,
            source_type=data.source_type,
            validation_config=(
                data.validation_config.model_dump() if data.validation_config else None
            ),
            is_active=True,
        )
        try:
            self.repository.create(source)
            self.db.commit()
            self.db.refresh(source)
            return source
        except SQLAlchemyError as exc:
            self.db.rollback()
            logger.error("Failed to create data source: %s", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="An error occurred while processing the data source.",
            ) from None

    def get_source(self, source_id: int) -> DataSource:
        """Retrieves a data source by ID or raises HTTP 404 if not found."""
        source = self.repository.get_by_id(source_id)
        if source is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Data source with ID {source_id} not found.",
            )
        return source

    def list_sources(
        self,
        skip: int = 0,
        limit: int = 100,
        is_active: bool | None = None,
    ) -> list[DataSource]:
        """Lists data sources matching the criteria."""
        return self.repository.list(skip=skip, limit=limit, is_active=is_active)

    def update_source(
        self,
        source_id: int,
        data: DataSourceUpdate,
    ) -> DataSource:
        """Partially updates an existing data source."""
        source = self.get_source(source_id)
        update_data = data.model_dump(exclude_unset=True)

        try:
            self.repository.update(source, update_data)
            self.db.commit()
            self.db.refresh(source)
            return source
        except SQLAlchemyError as exc:
            self.db.rollback()
            logger.error(
                "Failed to update data source %s: %s",
                source_id,
                type(exc).__name__,
            )
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="An error occurred while processing the data source.",
            ) from None

    def set_active_status(self, source_id: int, is_active: bool) -> DataSource:
        """Sets the active status of a data source."""
        source = self.get_source(source_id)
        if source.is_active == is_active:
            return source

        try:
            self.repository.update(source, {"is_active": is_active})
            self.db.commit()
            self.db.refresh(source)
            return source
        except SQLAlchemyError as exc:
            self.db.rollback()
            logger.error(
                "Failed to update active status for data source %s: %s",
                source_id,
                type(exc).__name__,
            )
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="An error occurred while processing the data source.",
            ) from None
