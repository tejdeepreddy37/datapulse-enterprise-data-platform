"""Service orchestrating source verification, batch tracking, and Bronze persistence."""

import logging
import re
import uuid
from collections.abc import Callable
from datetime import UTC, datetime

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.adapters.factory import AdapterFactory
from app.core.config import Settings, get_settings
from app.models.data_source import DataSource
from app.models.ingestion_batch import IngestionBatch
from app.repositories.batch import BatchRepository
from app.schemas.ingestion import IngestionResult, RestApiIngestParams
from app.services.data_source import DataSourceService

logger = logging.getLogger(__name__)


class IngestionService:
    """Service coordinating two-phase data ingestion and Bronze storage pipelines."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.data_source_service = DataSourceService(db)
        self.batch_repository = BatchRepository(db)

    def _validate_source(
        self,
        source_id: int,
        expected_type_category: str,
    ) -> DataSource:
        """Validate source existence, active status, and protocol compatibility."""
        source = self.data_source_service.get_source(source_id)

        if not source.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Data source with ID {source_id} is inactive.",
            )

        st = source.source_type.strip().lower()
        if expected_type_category == "csv" and st != "csv":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Source ID {source_id} has type '{source.source_type}', "
                    "expected 'csv' for CSV ingestion."
                ),
            )

        if expected_type_category == "rest" and st not in (
            "rest",
            "rest_api",
            "api",
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Source ID {source_id} has type '{source.source_type}', "
                    "expected 'rest' for REST API ingestion."
                ),
            )

        return source

    def _sanitize_error_message(self, message: str) -> str:
        """Strips embedded credentials and sensitive keywords from error strings."""
        # Redact URL credentials: protocol://user:pass@host -> protocol://user:***@host
        sanitized = re.sub(r"://([^:]+):([^@]+)@", r"://\1:***REDACTED***@", message)
        # Redact common key=value or key: value secrets
        for kw in ("token", "key", "secret", "password", "auth", "credential"):
            sanitized = re.sub(
                rf"({kw}['\"]?\s*[:=]\s*['\"]?)([^'\"\s,\)]+)",
                r"\1***REDACTED***",
                sanitized,
                flags=re.IGNORECASE,
            )
        return sanitized

    def _execute_pipeline(
        self,
        source: DataSource,
        adapter_fn: Callable[[uuid.UUID], IngestionResult],
    ) -> IngestionResult:
        """Coordinates two-phase batch lifecycle and Bronze record persistence.

        Phase 1: Registers IngestionBatch with status 'running' and commits.
        Phase 2: Executes adapter, bulk persists Bronze records, updates batch to
                 'succeeded', and commits atomically.
        Failure: Rolls back uncommitted Bronze writes, reloads batch, transitions
                 status to 'failed' with sanitized diagnostics, and commits.
        """
        # Phase 1: Register batch as running
        batch = IngestionBatch(
            source_id=source.id,
            status="running",
            records_received=0,
            records_stored=0,
            bytes_received=0,
            started_at=datetime.now(UTC),
            completed_at=None,
            error_message=None,
            batch_metadata={},
        )
        self.batch_repository.create_batch(batch)
        self.db.commit()
        self.db.refresh(batch)

        batch_pk = batch.id
        public_uuid = batch.batch_id

        # Phase 2: Execute adapter extraction and atomic Bronze persistence
        result: IngestionResult | None = None
        try:
            result = adapter_fn(public_uuid)

            # Persist raw extracted records to Bronze storage
            self.batch_repository.bulk_create_records(
                batch_id=batch_pk,
                records=result.records,
            )

            # Update batch to succeeded and commit atomically with Bronze records
            self.batch_repository.update_batch(
                batch=batch,
                update_data={
                    "status": "succeeded",
                    "records_received": result.records_count,
                    "records_stored": len(result.records),
                    "bytes_received": result.bytes_received,
                    "completed_at": datetime.now(UTC),
                    "error_message": None,
                    "batch_metadata": result.metadata,
                },
            )
            self.db.commit()
        except Exception as exc:
            # Atomic rollback: instantly discards any uncommitted Bronze writes
            self.db.rollback()
            self._record_batch_failure(batch_pk, exc, result)

            if isinstance(exc, HTTPException):
                raise exc

            logger.exception("Unexpected error during ingestion execution")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="An error occurred while processing the data source.",
            ) from None

        # Return success response outside the transaction failure handling block.
        # This guarantees that post-commit response construction or serialization
        # errors cannot mutate or invalidate an already-committed batch.
        assert result is not None
        return IngestionResult(
            batch_id=public_uuid,
            source_id=result.source_id,
            source_name=result.source_name,
            source_type=result.source_type,
            status="success",
            records_count=result.records_count,
            records_stored=len(result.records),
            records=result.records,
            execution_duration_ms=result.execution_duration_ms,
            bytes_received=result.bytes_received,
            extracted_at=result.extracted_at,
            metadata=result.metadata,
        )

    def _record_batch_failure(
        self,
        batch_pk: int,
        exc: Exception,
        result: IngestionResult | None,
    ) -> None:
        """Records failure state and metrics in a dedicated failure transaction."""
        try:
            failed_batch = self.batch_repository.get_batch_by_id(batch_pk)
            if failed_batch:
                raw_error = (
                    str(exc.detail)
                    if isinstance(exc, HTTPException)
                    else "Unexpected internal error during data ingestion."
                )
                sanitized_error = self._sanitize_error_message(raw_error)

                rec_received = (
                    result.records_count
                    if result is not None and hasattr(result, "records_count")
                    else 0
                )
                bytes_rec = (
                    result.bytes_received
                    if result is not None and hasattr(result, "bytes_received")
                    else 0
                )

                self.batch_repository.update_batch(
                    batch=failed_batch,
                    update_data={
                        "status": "failed",
                        "completed_at": datetime.now(UTC),
                        "error_message": sanitized_error,
                        "records_received": rec_received,
                        "records_stored": 0,
                        "bytes_received": bytes_rec,
                    },
                )
                self.db.commit()
        except Exception as db_exc:
            logger.critical(
                "Failed to record batch failure for batch ID %d: %s",
                batch_pk,
                type(db_exc).__name__,
            )
            self.db.rollback()

    def ingest_csv(
        self,
        source_id: int,
        file: UploadFile,
        delimiter: str = ",",
    ) -> IngestionResult:
        """Ingest CSV data for a registered, active data source into Bronze."""
        source = self._validate_source(source_id, expected_type_category="csv")
        adapter = AdapterFactory.get_adapter(source)
        return self._execute_pipeline(
            source=source,
            adapter_fn=lambda batch_id: adapter.extract(
                file=file, delimiter=delimiter, batch_id=batch_id
            ),
        )

    def ingest_rest(
        self,
        source_id: int,
        params: RestApiIngestParams,
    ) -> IngestionResult:
        """Ingest REST API data for a registered, active data source into Bronze."""
        source = self._validate_source(source_id, expected_type_category="rest")
        adapter = AdapterFactory.get_adapter(source)
        return self._execute_pipeline(
            source=source,
            adapter_fn=lambda batch_id: adapter.extract(
                params=params, batch_id=batch_id
            ),
        )
