"""Endpoints for inspecting ingestion batches and raw Bronze records."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.repositories.batch import BatchRepository
from app.schemas.batch import BatchDetailRead, BatchRead, BronzeRecordRead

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
