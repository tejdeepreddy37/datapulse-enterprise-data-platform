import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.bronze_record import BronzeRecord
from app.models.ingestion_batch import IngestionBatch


class BatchRepository:
    """Repository managing persistence for IngestionBatch and BronzeRecord.

    Note: Repositories must not commit or roll back transactions. Transactional
    boundaries and commit/rollback decisions belong strictly to the service layer.
    """

    def __init__(self, db: Session) -> None:
        self.db = db

    def create_batch(self, batch: IngestionBatch) -> IngestionBatch:
        """Adds a new IngestionBatch to the session and flushes."""
        self.db.add(batch)
        self.db.flush()
        return batch

    def get_batch_by_id(
        self,
        internal_id: int,
        for_update: bool = False,
    ) -> IngestionBatch | None:
        """Retrieves an IngestionBatch by primary key, with optional row locking."""
        if for_update and self.db.bind and self.db.bind.dialect.name == "postgresql":
            stmt = (
                select(IngestionBatch)
                .where(IngestionBatch.id == internal_id)
                .with_for_update()
            )
            return self.db.scalars(stmt).first()
        return self.db.get(IngestionBatch, internal_id)

    def get_batch_by_uuid(
        self,
        batch_uuid: uuid.UUID,
        for_update: bool = False,
    ) -> IngestionBatch | None:
        """Retrieves an IngestionBatch by its public UUID, with optional row locking."""
        stmt = select(IngestionBatch).where(IngestionBatch.batch_id == batch_uuid)
        if for_update and self.db.bind and self.db.bind.dialect.name == "postgresql":
            stmt = stmt.with_for_update()
        return self.db.scalars(stmt).first()

    def list_batches(
        self,
        skip: int = 0,
        limit: int = 20,
        source_id: int | None = None,
        status: str | None = None,
    ) -> list[IngestionBatch]:
        """Queries ingestion batches with optional filters and stable ordering."""
        stmt = select(IngestionBatch)
        if source_id is not None:
            stmt = stmt.where(IngestionBatch.source_id == source_id)
        if status is not None:
            stmt = stmt.where(IngestionBatch.status == status)
        stmt = (
            stmt.order_by(IngestionBatch.created_at.desc(), IngestionBatch.id.desc())
            .offset(skip)
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def update_batch(
        self,
        batch: IngestionBatch,
        update_data: dict[str, Any],
    ) -> IngestionBatch:
        """Applies field updates to an IngestionBatch and flushes."""
        for field, value in update_data.items():
            if hasattr(batch, field):
                setattr(batch, field, value)
        self.db.flush()
        return batch

    def bulk_create_records(
        self,
        batch_id: int,
        records: list[dict[str, Any]],
    ) -> int:
        """Bulk inserts extracted raw records as BronzeRecord entities."""
        if not records:
            return 0

        bronze_objects = [
            BronzeRecord(
                batch_id=batch_id,
                record_index=idx,
                raw_data=record,
            )
            for idx, record in enumerate(records)
        ]
        self.db.add_all(bronze_objects)
        self.db.flush()
        return len(bronze_objects)

    def list_records_for_batch(
        self,
        batch_id: int,
        skip: int = 0,
        limit: int = 50,
    ) -> list[BronzeRecord]:
        """Queries raw Bronze records for a batch ordered by record_index ASC."""
        stmt = (
            select(BronzeRecord)
            .where(BronzeRecord.batch_id == batch_id)
            .order_by(BronzeRecord.record_index.asc())
            .offset(skip)
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())
