"""Repository managing persistence for Data Quality, Silver, and Rejections."""

import uuid
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.data_quality_run import DataQualityRun
from app.models.ingestion_batch import IngestionBatch
from app.models.rejected_record import RejectedRecord
from app.models.silver_record import SilverRecord


class QualityRepository:
    """Encapsulates persistence operations for the Data Quality and Silver layers.

    Note: Repositories must not commit or roll back transactions. Transactional
    boundaries and commit/rollback decisions belong strictly to the service layer.
    """

    def __init__(self, db: Session) -> None:
        self.db = db

    def create_run(self, run: DataQualityRun) -> DataQualityRun:
        """Adds a new DataQualityRun entity to the session and flushes."""
        self.db.add(run)
        self.db.flush()
        return run

    def get_run_by_id(self, run_pk: int) -> DataQualityRun | None:
        """Retrieves a DataQualityRun by internal integer primary key."""
        return self.db.get(DataQualityRun, run_pk)

    def get_run_by_uuid(self, run_uuid: uuid.UUID) -> DataQualityRun | None:
        """Retrieves a DataQualityRun by public UUID."""
        stmt = select(DataQualityRun).where(DataQualityRun.run_id == run_uuid)
        return self.db.scalars(stmt).first()

    def list_runs(
        self,
        skip: int = 0,
        limit: int = 20,
        batch_uuid: uuid.UUID | None = None,
        status: str | None = None,
    ) -> list[DataQualityRun]:
        """Lists DataQualityRun records with eager-loaded batch (no N+1)."""
        stmt = select(DataQualityRun).options(joinedload(DataQualityRun.batch))
        if batch_uuid is not None:
            stmt = stmt.join(DataQualityRun.batch).where(
                IngestionBatch.batch_id == batch_uuid
            )
        if status is not None:
            stmt = stmt.where(DataQualityRun.status == status)
        stmt = stmt.order_by(DataQualityRun.id.desc()).offset(skip).limit(limit)
        return list(self.db.scalars(stmt).all())

    def get_latest_succeeded_run_for_batch(
        self, batch_id: int
    ) -> DataQualityRun | None:
        """Checks if a batch already has a successfully completed quality run."""
        stmt = (
            select(DataQualityRun)
            .where(
                DataQualityRun.batch_id == batch_id,
                DataQualityRun.status == "succeeded",
            )
            .order_by(DataQualityRun.id.desc())
        )
        return self.db.scalars(stmt).first()

    def get_active_run_for_batch(self, batch_id: int) -> DataQualityRun | None:
        """Checks if a batch currently has an active ('running') quality run."""
        stmt = (
            select(DataQualityRun)
            .where(
                DataQualityRun.batch_id == batch_id,
                DataQualityRun.status == "running",
            )
            .order_by(DataQualityRun.id.desc())
        )
        return self.db.scalars(stmt).first()

    def update_run(
        self,
        run: DataQualityRun,
        update_data: dict[str, Any],
    ) -> DataQualityRun:
        """Applies field updates to a DataQualityRun entity and flushes."""
        for field, value in update_data.items():
            if hasattr(run, field):
                setattr(run, field, value)
        self.db.flush()
        return run

    def bulk_create_silver_records(
        self,
        records: list[SilverRecord],
    ) -> int:
        """Bulk inserts validated records into Silver storage.

        Guarantees mutual exclusivity with rejected_records.
        """
        if not records:
            return 0
        bronze_ids = [r.bronze_record_id for r in records]
        existing_rejected = list(
            self.db.scalars(
                select(RejectedRecord.bronze_record_id).where(
                    RejectedRecord.bronze_record_id.in_(bronze_ids)
                )
            ).all()
        )
        if existing_rejected:
            raise IntegrityError(
                statement="bulk_create_silver_records",
                params={"bronze_ids": bronze_ids},
                orig=Exception(
                    f"Bronze record(s) {existing_rejected} already exist in "
                    "rejected_records"
                ),
            )
        self.db.add_all(records)
        self.db.flush()
        return len(records)

    def bulk_create_rejected_records(
        self,
        records: list[RejectedRecord],
    ) -> int:
        """Bulk inserts invalid records into Rejection storage.

        Guarantees mutual exclusivity with silver_records.
        """
        if not records:
            return 0
        bronze_ids = [r.bronze_record_id for r in records]
        existing_silver = list(
            self.db.scalars(
                select(SilverRecord.bronze_record_id).where(
                    SilverRecord.bronze_record_id.in_(bronze_ids)
                )
            ).all()
        )
        if existing_silver:
            raise IntegrityError(
                statement="bulk_create_rejected_records",
                params={"bronze_ids": bronze_ids},
                orig=Exception(
                    f"Bronze record(s) {existing_silver} already exist in "
                    "silver_records"
                ),
            )
        self.db.add_all(records)
        self.db.flush()
        return len(records)

    def list_silver_records_for_batch(
        self,
        batch_id: int,
        skip: int = 0,
        limit: int = 50,
    ) -> list[SilverRecord]:
        """Queries Silver records for a batch ordered by record_index ASC."""
        stmt = (
            select(SilverRecord)
            .where(SilverRecord.batch_id == batch_id)
            .order_by(SilverRecord.record_index.asc())
            .offset(skip)
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def list_rejected_records_for_batch(
        self,
        batch_id: int,
        skip: int = 0,
        limit: int = 50,
    ) -> list[RejectedRecord]:
        """Queries Rejected records for a batch ordered by record_index ASC."""
        stmt = (
            select(RejectedRecord)
            .where(RejectedRecord.batch_id == batch_id)
            .order_by(RejectedRecord.record_index.asc())
            .offset(skip)
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def get_rejected_record_by_id(self, record_id: int) -> RejectedRecord | None:
        """Retrieves a single rejected record by primary key."""
        return self.db.get(RejectedRecord, record_id)

    def list_rejected_records(
        self,
        skip: int = 0,
        limit: int = 50,
        batch_uuid: uuid.UUID | None = None,
    ) -> list[RejectedRecord]:
        """Lists RejectedRecord rows across batches with eager-loaded batch."""
        stmt = select(RejectedRecord).options(joinedload(RejectedRecord.batch))
        if batch_uuid is not None:
            stmt = stmt.join(RejectedRecord.batch).where(
                IngestionBatch.batch_id == batch_uuid
            )
        stmt = (
            stmt.order_by(RejectedRecord.rejected_at.desc(), RejectedRecord.id.desc())
            .offset(skip)
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all())

    def clear_records_for_failed_runs(self, batch_id: int) -> None:
        """Removes records belonging exclusively to failed runs of a batch."""
        failed_run_ids_stmt = select(DataQualityRun.id).where(
            DataQualityRun.batch_id == batch_id,
            DataQualityRun.status == "failed",
        )
        self.db.execute(
            delete(SilverRecord).where(
                SilverRecord.batch_id == batch_id,
                SilverRecord.run_id.in_(failed_run_ids_stmt),
            )
        )
        self.db.execute(
            delete(RejectedRecord).where(
                RejectedRecord.batch_id == batch_id,
                RejectedRecord.run_id.in_(failed_run_ids_stmt),
            )
        )
        self.db.flush()

    def clear_records_for_batch(self, batch_id: int) -> None:
        """Removes existing silver or rejected records for failed runs of a batch."""
        self.clear_records_for_failed_runs(batch_id)
