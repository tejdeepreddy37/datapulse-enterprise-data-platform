"""Endpoints for Data Quality execution, Silver records, and Rejected records."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.api.v1.endpoints.auth import get_current_user
from app.db.session import get_db
from app.models.data_quality_run import DataQualityRun
from app.models.rejected_record import RejectedRecord
from app.models.silver_record import SilverRecord
from app.models.user import User
from app.schemas.quality import (
    QualityRunRead,
    RejectedRecordRead,
    RejectionReason,
    SilverRecordRead,
)
from app.services.quality_service import DataQualityService

router = APIRouter(tags=["Data Quality & Silver"])


def get_quality_service(
    db: Annotated[Session, Depends(get_db)],
) -> DataQualityService:
    """Injects DataQualityService backed by the request database session."""
    return DataQualityService(db)


def _map_run(run: DataQualityRun) -> QualityRunRead:
    """Transforms DataQualityRun ORM entity into QualityRunRead schema."""
    batch_uuid = run.batch.batch_id if run.batch else uuid.UUID(int=0)
    return QualityRunRead(
        id=run.id,
        run_id=run.run_id,
        batch_id=batch_uuid,
        status=run.status,
        records_examined=run.records_examined,
        records_valid=run.records_valid,
        records_rejected=run.records_rejected,
        started_at=run.started_at,
        completed_at=run.completed_at,
        error_message=run.error_message,
        summary=run.summary,
    )


def _map_silver(record: SilverRecord, batch_uuid: uuid.UUID) -> SilverRecordRead:
    """Transforms SilverRecord ORM entity into SilverRecordRead schema."""
    return SilverRecordRead(
        id=record.id,
        batch_id=batch_uuid,
        bronze_record_id=record.bronze_record_id,
        record_index=record.record_index,
        standardized_data=record.standardized_data,
        created_at=record.created_at,
    )


def _map_rejected(record: RejectedRecord, batch_uuid: uuid.UUID) -> RejectedRecordRead:
    """Transforms RejectedRecord ORM entity into RejectedRecordRead schema."""
    return RejectedRecordRead(
        id=record.id,
        batch_id=batch_uuid,
        bronze_record_id=record.bronze_record_id,
        record_index=record.record_index,
        rejection_reasons=[RejectionReason(**r) for r in record.rejection_reasons],
        rejected_at=record.rejected_at,
    )


@router.post(
    "/batches/{batch_id}/process",
    response_model=QualityRunRead,
    status_code=status.HTTP_200_OK,
    summary="Process Ingestion Batch Quality",
    description=(
        "Executes data quality validation and normalisation for a succeeded "
        "batch, persisting valid records to Silver and invalid records to Rejection."
    ),
)
def process_batch(
    batch_id: Annotated[uuid.UUID, Path(description="Public IngestionBatch UUID")],
    service: Annotated[DataQualityService, Depends(get_quality_service)],
) -> QualityRunRead:
    """Triggers synchronous Data Quality validation for a batch."""
    run = service.process_batch(batch_id)
    return _map_run(run)


@router.get(
    "/quality-runs",
    response_model=list[QualityRunRead],
    status_code=status.HTTP_200_OK,
    summary="List Data Quality Runs",
    description=(
        "Retrieves paginated Data Quality runs with optional batch_id and "
        "status filtering."
    ),
)
def list_quality_runs(
    current_user: Annotated[User, Depends(get_current_user)],
    service: Annotated[DataQualityService, Depends(get_quality_service)],
    skip: Annotated[int, Query(description="Number of runs to skip", ge=0)] = 0,
    limit: Annotated[
        int, Query(description="Maximum runs to return", ge=1, le=100)
    ] = 20,
    batch_id: Annotated[
        uuid.UUID | None, Query(description="Filter by batch UUID")
    ] = None,
    run_status: Annotated[
        str | None,
        Query(
            alias="status",
            description="Filter by status (running, succeeded, failed)",
            pattern="^(running|succeeded|failed)$",
        ),
    ] = None,
) -> list[QualityRunRead]:
    """Lists persisted Data Quality runs."""
    _ = current_user
    runs = service.list_runs(
        skip=skip,
        limit=limit,
        batch_uuid=batch_id,
        run_status=run_status,
    )
    return [_map_run(r) for r in runs]


@router.get(
    "/quality-runs/{run_id}",
    response_model=QualityRunRead,
    status_code=status.HTTP_200_OK,
    summary="Get Data Quality Run Detail",
    description="Retrieves status, metrics, and diagnostics for a quality run.",
)
def get_quality_run(
    run_id: Annotated[uuid.UUID, Path(description="Public DataQualityRun UUID")],
    service: Annotated[DataQualityService, Depends(get_quality_service)],
) -> QualityRunRead:
    """Retrieves Data Quality run details or raises HTTP 404."""
    run = service.get_run(run_id)
    return _map_run(run)


@router.get(
    "/batches/{batch_id}/silver-records",
    response_model=list[SilverRecordRead],
    status_code=status.HTTP_200_OK,
    summary="List Silver Records for Batch",
    description="Retrieves paginated Silver records in record_index ASC order.",
)
def list_silver_records(
    batch_id: Annotated[uuid.UUID, Path(description="Public IngestionBatch UUID")],
    service: Annotated[DataQualityService, Depends(get_quality_service)],
    skip: Annotated[int, Query(description="Number of records to skip", ge=0)] = 0,
    limit: Annotated[
        int, Query(description="Maximum records to return", ge=1, le=500)
    ] = 50,
) -> list[SilverRecordRead]:
    """Queries Silver layer records for a batch."""
    batch, records = service.list_silver_records(
        batch_uuid=batch_id,
        skip=skip,
        limit=limit,
    )
    return [_map_silver(r, batch.batch_id) for r in records]


@router.get(
    "/batches/{batch_id}/rejected-records",
    response_model=list[RejectedRecordRead],
    status_code=status.HTTP_200_OK,
    summary="List Rejected Records for Batch",
    description=(
        "Retrieves paginated rejected records with detailed reasons in "
        "record_index ASC order."
    ),
)
def list_rejected_records(
    batch_id: Annotated[uuid.UUID, Path(description="Public IngestionBatch UUID")],
    service: Annotated[DataQualityService, Depends(get_quality_service)],
    skip: Annotated[int, Query(description="Number of records to skip", ge=0)] = 0,
    limit: Annotated[
        int, Query(description="Maximum records to return", ge=1, le=500)
    ] = 50,
) -> list[RejectedRecordRead]:
    """Queries Rejected layer records for a batch."""
    batch, records = service.list_rejected_records(
        batch_uuid=batch_id,
        skip=skip,
        limit=limit,
    )
    return [_map_rejected(r, batch.batch_id) for r in records]


@router.get(
    "/rejected-records",
    response_model=list[RejectedRecordRead],
    status_code=status.HTTP_200_OK,
    summary="List Rejected Records Across Batches",
    description=(
        "Retrieves paginated quarantined records across batches with optional "
        "batch_id filtering."
    ),
)
def list_all_rejected_records(
    current_user: Annotated[User, Depends(get_current_user)],
    service: Annotated[DataQualityService, Depends(get_quality_service)],
    skip: Annotated[int, Query(description="Number of records to skip", ge=0)] = 0,
    limit: Annotated[
        int, Query(description="Maximum records to return", ge=1, le=200)
    ] = 50,
    batch_id: Annotated[
        uuid.UUID | None, Query(description="Filter by batch UUID")
    ] = None,
) -> list[RejectedRecordRead]:
    """Lists quarantined records across batches."""
    _ = current_user
    records = service.list_all_rejected_records(
        skip=skip,
        limit=limit,
        batch_uuid=batch_id,
    )
    return [
        _map_rejected(r, r.batch.batch_id if r.batch else uuid.UUID(int=0))
        for r in records
    ]


@router.get(
    "/rejected-records/{record_id}",
    response_model=RejectedRecordRead,
    status_code=status.HTTP_200_OK,
    summary="Get Rejected Record Detail",
    description="Retrieves detailed diagnostics for a single rejected record.",
)
def get_rejected_record(
    record_id: Annotated[int, Path(description="Internal Rejected record ID", ge=1)],
    service: Annotated[DataQualityService, Depends(get_quality_service)],
) -> RejectedRecordRead:
    """Retrieves a single rejected record by primary key."""
    record = service.get_rejected_record(record_id)
    batch_uuid = record.batch.batch_id if record.batch else uuid.UUID(int=0)
    return _map_rejected(record, batch_uuid)
