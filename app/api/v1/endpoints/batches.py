"""Endpoints for inspecting ingestion batches and raw Bronze records."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy.orm import Session

from app.api.v1.endpoints.auth import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.repositories.batch import BatchRepository
from app.schemas.batch import (
    BatchDetailRead,
    BatchLineageResponse,
    BatchRead,
    BronzeRecordRead,
    RecordLineageItem,
)
from app.schemas.data_source import DataSourceResponse
from app.schemas.quality import QualityRunRead, RejectionReason

router = APIRouter(prefix="/batches", tags=["Batches"])


def get_batch_repository(
    db: Annotated[Session, Depends(get_db)],
) -> BatchRepository:
    """Injects BatchRepository backed by the request database session."""
    return BatchRepository(db)


@router.get(
    "",
    response_model=list[BatchRead],
    status_code=status.HTTP_200_OK,
    summary="List Ingestion Batches",
    description=(
        "Queries historical ingestion batches with optional filtering and pagination."
    ),
)
def list_batches(
    repository: Annotated[BatchRepository, Depends(get_batch_repository)],
    skip: Annotated[int, Query(description="Number of batches to skip", ge=0)] = 0,
    limit: Annotated[
        int, Query(description="Maximum batches to return", ge=1, le=100)
    ] = 20,
    source_id: Annotated[
        int | None, Query(description="Filter by data source ID", ge=1)
    ] = None,
    batch_status: Annotated[
        str | None,
        Query(
            alias="status",
            description="Filter by batch status (running, succeeded, failed)",
            pattern="^(running|succeeded|failed)$",
        ),
    ] = None,
) -> list[BatchRead]:
    """Retrieves ingestion batches with stable newest-first ordering."""
    return repository.list_batches(
        skip=skip,
        limit=limit,
        source_id=source_id,
        status=batch_status,
    )


@router.get(
    "/{batch_id}",
    response_model=BatchDetailRead,
    status_code=status.HTTP_200_OK,
    summary="Get Ingestion Batch Detail",
    description=(
        "Retrieves operational metadata and diagnostics for a specific batch by "
        "public UUID."
    ),
)
def get_batch(
    batch_id: Annotated[uuid.UUID, Path(description="Public batch UUID")],
    repository: Annotated[BatchRepository, Depends(get_batch_repository)],
) -> BatchDetailRead:
    """Retrieves detailed operational batch information or raises HTTP 404."""
    batch = repository.get_batch_by_uuid(batch_id)
    if not batch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch with ID '{batch_id}' not found.",
        )
    return BatchDetailRead.model_validate(batch)


@router.get(
    "/{batch_id}/records",
    response_model=list[BronzeRecordRead],
    status_code=status.HTTP_200_OK,
    summary="Get Bronze Raw Records",
    description=(
        "Retrieves raw Bronze records for a specific batch ordered by record_index ASC."
    ),
)
def get_batch_records(
    batch_id: Annotated[uuid.UUID, Path(description="Public batch UUID")],
    repository: Annotated[BatchRepository, Depends(get_batch_repository)],
    skip: Annotated[int, Query(description="Number of records to skip", ge=0)] = 0,
    limit: Annotated[
        int, Query(description="Maximum records to return", ge=1, le=500)
    ] = 50,
) -> list[BronzeRecordRead]:
    """Retrieves raw Bronze records for a verified batch or raises HTTP 404."""
    batch = repository.get_batch_by_uuid(batch_id)
    if not batch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch with ID '{batch_id}' not found.",
        )

    records = repository.list_records_for_batch(
        batch_id=batch.id,
        skip=skip,
        limit=limit,
    )

    # Resolve public batch_id and source_id through batch relationship
    return [
        BronzeRecordRead(
            id=record.id,
            batch_id=batch.batch_id,
            source_id=batch.source_id,
            record_index=record.record_index,
            raw_data=record.raw_data,
            ingested_at=record.ingested_at,
        )
        for record in records
    ]


@router.get(
    "/{batch_id}/lineage",
    response_model=BatchLineageResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Persisted Batch Lineage",
    description=(
        "Retrieves paginated end-to-end record lineage from Source and Batch "
        "through Bronze, Data Quality, Silver/Quarantine, and Gold promotion."
    ),
)
def get_batch_lineage(
    batch_id: Annotated[uuid.UUID, Path(description="Public batch UUID")],
    current_user: Annotated[User, Depends(get_current_user)],
    repository: Annotated[BatchRepository, Depends(get_batch_repository)],
    skip: Annotated[int, Query(description="Number of records to skip", ge=0)] = 0,
    limit: Annotated[
        int, Query(description="Maximum records to return", ge=1, le=500)
    ] = 50,
) -> BatchLineageResponse:
    """Returns persisted end-to-end lineage for a batch without N+1 queries."""
    _ = current_user
    batch = repository.get_batch_with_source(batch_id)
    if not batch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch with ID '{batch_id}' not found.",
        )

    total_records = repository.count_records_for_batch(batch.id)
    quality_run = repository.get_latest_quality_run_for_batch(batch.id)
    bronze_records = repository.list_records_for_batch(
        batch_id=batch.id,
        skip=skip,
        limit=limit,
    )
    (
        silver_by_bronze,
        rejected_by_bronze,
        gold_inv_by_silver,
        gold_sales_by_silver,
    ) = repository.get_lineage_maps([r.id for r in bronze_records])

    lineage_items: list[RecordLineageItem] = []
    for rec in bronze_records:
        silver = silver_by_bronze.get(rec.id)
        rejected = rejected_by_bronze.get(rec.id)

        if silver is not None:
            gold_inv = gold_inv_by_silver.get(silver.id)
            gold_sales = gold_sales_by_silver.get(silver.id)
            lineage_items.append(
                RecordLineageItem(
                    bronze_record_id=rec.id,
                    record_index=rec.record_index,
                    raw_data=rec.raw_data,
                    ingested_at=rec.ingested_at,
                    outcome="promoted",
                    silver_record_id=silver.id,
                    standardized_data=silver.standardized_data,
                    gold_inventory_item_id=gold_inv.id if gold_inv else None,
                    gold_sales_contribution_id=(
                        gold_sales.id if gold_sales else None
                    ),
                    promoted_to_gold=bool(gold_inv or gold_sales),
                )
            )
        elif rejected is not None:
            lineage_items.append(
                RecordLineageItem(
                    bronze_record_id=rec.id,
                    record_index=rec.record_index,
                    raw_data=rec.raw_data,
                    ingested_at=rec.ingested_at,
                    outcome="quarantined",
                    rejected_record_id=rejected.id,
                    rejection_reasons=[
                        RejectionReason(**r) for r in rejected.rejection_reasons
                    ],
                )
            )
        else:
            lineage_items.append(
                RecordLineageItem(
                    bronze_record_id=rec.id,
                    record_index=rec.record_index,
                    raw_data=rec.raw_data,
                    ingested_at=rec.ingested_at,
                    outcome="pending",
                )
            )

    quality_run_read = (
        QualityRunRead(
            id=quality_run.id,
            run_id=quality_run.run_id,
            batch_id=batch.batch_id,
            status=quality_run.status,
            records_examined=quality_run.records_examined,
            records_valid=quality_run.records_valid,
            records_rejected=quality_run.records_rejected,
            started_at=quality_run.started_at,
            completed_at=quality_run.completed_at,
            error_message=quality_run.error_message,
            summary=quality_run.summary,
        )
        if quality_run
        else None
    )

    return BatchLineageResponse(
        batch=BatchDetailRead.model_validate(batch),
        source=DataSourceResponse.model_validate(batch.source),
        quality_run=quality_run_read,
        total_records=total_records,
        skip=skip,
        limit=limit,
        records=lineage_items,
    )
