"""Service coordinating Data Quality validation, Silver layer, and run tracking."""

import logging
import re
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.data_quality_run import DataQualityRun
from app.models.ingestion_batch import IngestionBatch
from app.models.rejected_record import RejectedRecord
from app.models.silver_record import SilverRecord
from app.repositories.batch import BatchRepository
from app.repositories.quality import QualityRepository
from app.schemas.validation_config import ValidationConfig
from app.services.quality_engine import DataQualityEngine

logger = logging.getLogger(__name__)


class DataQualityService:
    """Coordinates Bronze-to-Silver data quality pipeline execution."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.quality_repository = QualityRepository(db)
        self.batch_repository = BatchRepository(db)

    def _sanitize_error_message(self, message: str) -> str:
        """Strips embedded credentials and sensitive keywords from error strings."""
        sanitized = re.sub(r"://([^:]+):([^@]+)@", r"://\1:***REDACTED***@", message)
        for kw in ("token", "key", "secret", "password", "auth", "credential"):
            sanitized = re.sub(
                rf"({kw}['\"]?\s*[:=]\s*['\"]?)([^'\"\s,\)]+)",
                r"\1***REDACTED***",
                sanitized,
                flags=re.IGNORECASE,
            )
        return sanitized

    def process_batch(self, batch_uuid: uuid.UUID) -> DataQualityRun:
        """Executes data quality validation for a succeeded batch.

        Phase 1: Validates batch state, clears prior failed run data, registers a
                 new DataQualityRun with status 'running', and commits.
        Phase 2: Validates Bronze records, persists Silver records, persists
                 Rejected records, updates run to 'succeeded', and commits atomically.
        Failure: Rolls back uncommitted Silver/Rejected records, records run as
                 'failed' with sanitized diagnostics, and raises error.
        """
        # Validate batch exists (with row-level lock on Postgres)
        batch = self.batch_repository.get_batch_by_uuid(batch_uuid, for_update=True)
        if not batch:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Batch with ID '{batch_uuid}' not found.",
            )

        # Confirm ingestion batch is in succeeded state
        if batch.status != "succeeded":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Batch '{batch_uuid}' status is '{batch.status}', "
                    "expected 'succeeded' for quality processing."
                ),
            )

        # Prevent duplicate processing of already successfully processed batch
        existing_run = self.quality_repository.get_latest_succeeded_run_for_batch(
            batch.id
        )
        if existing_run:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Batch '{batch_uuid}' has already been successfully "
                    f"processed by quality run '{existing_run.run_id}'."
                ),
            )

        # Prevent concurrent processing if a run is already active
        active_run = self.quality_repository.get_active_run_for_batch(batch.id)
        if active_run:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Batch '{batch_uuid}' is currently being processed "
                    f"by active quality run '{active_run.run_id}'."
                ),
            )

        # Resolve validation configuration from data source
        source = batch.source
        validation_config: ValidationConfig | None = None
        if source and source.validation_config:
            try:
                validation_config = ValidationConfig.model_validate(
                    source.validation_config
                )
            except Exception as exc:
                logger.warning(
                    "Invalid validation configuration on source %d: %s",
                    source.id,
                    type(exc).__name__,
                )

        # Fetch Bronze records ordered by record_index ASC
        bronze_records = self.batch_repository.list_records_for_batch(
            batch_id=batch.id,
            skip=0,
            limit=500000,
        )

        # Clean prior partial data if retrying after a failed run
        # (scoped strictly to failed runs)
        self.quality_repository.clear_records_for_failed_runs(batch.id)

        # Phase 1: Register DataQualityRun as running
        run = DataQualityRun(
            batch_id=batch.id,
            status="running",
            records_examined=0,
            records_valid=0,
            records_rejected=0,
            started_at=datetime.now(UTC),
            completed_at=None,
            error_message=None,
            summary={},
        )
        try:
            self.quality_repository.create_run(run)
            self.db.commit()
            self.db.refresh(run)
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Batch '{batch_uuid}' is currently being processed "
                    "or has already been processed."
                ),
            ) from None

        run_pk = run.id

        # Phase 2: Execute validation and atomic Silver/Rejected persistence
        engine = DataQualityEngine(validation_config)
        silver_records: list[SilverRecord] = []
        rejected_records: list[RejectedRecord] = []
        rule_violations: dict[str, int] = {}

        for record in bronze_records:
            res = engine.validate_record(record.raw_data)
            if res.is_valid:
                silver_records.append(
                    SilverRecord(
                        run_id=run_pk,
                        batch_id=batch.id,
                        bronze_record_id=record.id,
                        record_index=record.record_index,
                        standardized_data=res.standardized_data,
                    )
                )
            else:
                for err in res.errors:
                    rule_violations[err.error_code] = (
                        rule_violations.get(err.error_code, 0) + 1
                    )
                rejected_records.append(
                    RejectedRecord(
                        run_id=run_pk,
                        batch_id=batch.id,
                        bronze_record_id=record.id,
                        record_index=record.record_index,
                        rejection_reasons=[err.to_dict() for err in res.errors],
                    )
                )

        total_examined = len(bronze_records)
        total_valid = len(silver_records)
        total_rejected = len(rejected_records)

        summary: dict[str, Any] = {
            "source_id": source.id if source else None,
            "source_name": source.name if source else None,
            "total_records": total_examined,
            "valid_records": total_valid,
            "rejected_records": total_rejected,
            "rule_violations": rule_violations,
        }

        try:
            self.quality_repository.bulk_create_silver_records(silver_records)
            self.quality_repository.bulk_create_rejected_records(rejected_records)
            self.quality_repository.update_run(
                run=run,
                update_data={
                    "status": "succeeded",
                    "records_examined": total_examined,
                    "records_valid": total_valid,
                    "records_rejected": total_rejected,
                    "completed_at": datetime.now(UTC),
                    "error_message": None,
                    "summary": summary,
                },
            )
            self.db.commit()
            self.db.refresh(run)
        except Exception as exc:
            self.db.rollback()
            self._record_run_failure(run_pk, exc)
            if isinstance(exc, HTTPException):
                raise exc
            logger.exception("Unexpected error during data quality persistence")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="An error occurred during data quality processing.",
            ) from None

        return run

    def _record_run_failure(self, run_pk: int, exc: Exception) -> None:
        """Records failure state in a dedicated failure transaction."""
        try:
            failed_run = self.quality_repository.get_run_by_id(run_pk)
            if failed_run:
                raw_error = (
                    str(exc.detail)
                    if isinstance(exc, HTTPException)
                    else "Internal error during quality processing."
                )
                sanitized = self._sanitize_error_message(raw_error)
                self.quality_repository.update_run(
                    run=failed_run,
                    update_data={
                        "status": "failed",
                        "completed_at": datetime.now(UTC),
                        "error_message": sanitized,
                    },
                )
                self.db.commit()
        except Exception as db_exc:
            logger.critical(
                "Failed to record quality run failure for run ID %d: %s",
                run_pk,
                type(db_exc).__name__,
            )
            self.db.rollback()

    def get_run(self, run_uuid: uuid.UUID) -> DataQualityRun:
        """Retrieves a DataQualityRun by public UUID or raises HTTP 404."""
        run = self.quality_repository.get_run_by_uuid(run_uuid)
        if not run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Quality run with ID '{run_uuid}' not found.",
            )
        return run

    def list_silver_records(
        self,
        batch_uuid: uuid.UUID,
        skip: int = 0,
        limit: int = 50,
    ) -> tuple[IngestionBatch, list[SilverRecord]]:
        """Retrieves paginated Silver records for a batch ordered by record_index."""
        batch = self.batch_repository.get_batch_by_uuid(batch_uuid)
        if not batch:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Batch with ID '{batch_uuid}' not found.",
            )
        records = self.quality_repository.list_silver_records_for_batch(
            batch_id=batch.id,
            skip=skip,
            limit=limit,
        )
        return batch, records

    def list_rejected_records(
        self,
        batch_uuid: uuid.UUID,
        skip: int = 0,
        limit: int = 50,
    ) -> tuple[IngestionBatch, list[RejectedRecord]]:
        """Retrieves paginated Rejected records for a batch ordered by record_index."""
        batch = self.batch_repository.get_batch_by_uuid(batch_uuid)
        if not batch:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Batch with ID '{batch_uuid}' not found.",
            )
        records = self.quality_repository.list_rejected_records_for_batch(
            batch_id=batch.id,
            skip=skip,
            limit=limit,
        )
        return batch, records

    def get_rejected_record(self, record_id: int) -> RejectedRecord:
        """Retrieves a specific rejected record by internal ID or raises HTTP 404."""
        record = self.quality_repository.get_rejected_record_by_id(record_id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Rejected record with ID {record_id} not found.",
            )
        return record

    def list_runs(
        self,
        skip: int = 0,
        limit: int = 20,
        batch_uuid: uuid.UUID | None = None,
        run_status: str | None = None,
    ) -> list[DataQualityRun]:
        """Lists persisted Data Quality runs with optional filters."""
        return self.quality_repository.list_runs(
            skip=skip,
            limit=limit,
            batch_uuid=batch_uuid,
            status=run_status,
        )

    def list_all_rejected_records(
        self,
        skip: int = 0,
        limit: int = 50,
        batch_uuid: uuid.UUID | None = None,
    ) -> list[RejectedRecord]:
        """Lists rejected records across batches with optional batch filter."""
        return self.quality_repository.list_rejected_records(
            skip=skip,
            limit=limit,
            batch_uuid=batch_uuid,
        )
