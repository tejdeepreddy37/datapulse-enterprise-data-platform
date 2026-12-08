"""API endpoints for Milestone 7: Gold layer incremental processing and analytics."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.repositories.gold import GoldRepository
from app.schemas.gold import (
    GoldInventoryItemRead,
    GoldInventoryListResponse,
    GoldProcessingRunRead,
    GoldProcessRequest,
    GoldRunsListResponse,
    GoldSalesListResponse,
    GoldSalesSummaryRead,
    GoldSupplierListResponse,
    GoldSupplierPerformanceRead,
    GoldWatermarkRead,
)
from app.services.gold_service import GoldService

router = APIRouter(tags=["gold"])

DbSession = Annotated[Session, Depends(get_db)]


# ----------------------------------------------------------------------------
# 1. Incremental Processing Triggers
# ----------------------------------------------------------------------------


@router.post(
    "/sources/{source_id}/gold/process",
    response_model=GoldProcessingRunRead,
    status_code=status.HTTP_200_OK,
    summary="Trigger incremental Gold processing for a source",
)
def process_source_gold(
    source_id: int,
    db: DbSession,
    request: GoldProcessRequest | None = None,
) -> GoldProcessingRunRead:
    """Processes eligible Silver records for a source incrementally."""
    service = GoldService(db)
    lookback = request.lookback_window if request else 0
    run = service.process_source_incrementally(
        source_id=source_id,
        lookback_window=lookback,
    )
    return GoldProcessingRunRead.model_validate(run)


@router.post(
    "/batches/{batch_id}/gold/process",
    response_model=GoldProcessingRunRead,
    status_code=status.HTTP_200_OK,
    summary="Process Silver records for a specific ingestion batch",
)
def process_batch_gold(
    batch_id: str,
    db: DbSession,
) -> GoldProcessingRunRead:
    """Processes Silver records associated with a specific batch into Gold."""
    service = GoldService(db)
    try:
        parsed_uuid = uuid.UUID(batch_id)
        run = service.process_batch_incrementally(batch_id=parsed_uuid)
    except ValueError:
        try:
            int_id = int(batch_id)
            run = service.process_batch_incrementally(batch_id=int_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Invalid batch identifier format: '{batch_id}'. "
                    "Must be UUID or integer."
                ),
            ) from None

    return GoldProcessingRunRead.model_validate(run)


# ----------------------------------------------------------------------------
# 2. Execution Run History
# ----------------------------------------------------------------------------


@router.get(
    "/gold/runs",
    response_model=GoldRunsListResponse,
    summary="List Gold processing runs with pagination and status filters",
)
def list_gold_runs(
    db: DbSession,
    source_id: Annotated[int | None, Query(description="Filter by source ID")] = None,
    status_filter: Annotated[
        str | None,
        Query(
            alias="status",
            description="Filter by status (running/succeeded/failed)",
        ),
    ] = None,
    skip: Annotated[int, Query(ge=0, description="Records to skip")] = 0,
    limit: Annotated[int, Query(ge=1, le=100, description="Page limit")] = 50,
) -> GoldRunsListResponse:
    """Retrieves paginated processing run telemetry and execution history."""
    repo = GoldRepository(db)
    runs, total = repo.list_runs(
        source_id=source_id,
        status=status_filter,
        skip=skip,
        limit=limit,
    )
    return GoldRunsListResponse(
        runs=[GoldProcessingRunRead.model_validate(r) for r in runs],
        total=total,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/gold/runs/{run_id}",
    response_model=GoldProcessingRunRead,
    summary="Retrieve detailed execution metadata for a processing run",
)
def get_gold_run(
    run_id: str,
    db: DbSession,
) -> GoldProcessingRunRead:
    """Retrieves single run execution detail including before/after watermarks."""
    repo = GoldRepository(db)
    run = None
    try:
        parsed_uuid = uuid.UUID(run_id)
        run = repo.get_run_by_uuid(parsed_uuid)
    except ValueError:
        try:
            int_id = int(run_id)
            from app.models.gold_processing_run import GoldProcessingRun

            run = db.get(GoldProcessingRun, int_id)
        except ValueError:
            pass

    if not run:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Gold processing run '{run_id}' not found.",
        )
    return GoldProcessingRunRead.model_validate(run)


# ----------------------------------------------------------------------------
# 3. Watermark Inspection
# ----------------------------------------------------------------------------


@router.get(
    "/gold/watermarks",
    response_model=list[GoldWatermarkRead],
    summary="List persistent watermarks across all data sources",
)
def list_gold_watermarks(
    db: DbSession,
) -> list[GoldWatermarkRead]:
    """Retrieves all high-watermark progress records stored in PostgreSQL."""
    repo = GoldRepository(db)
    watermarks = repo.list_watermarks()
    return [GoldWatermarkRead.model_validate(w) for w in watermarks]


@router.get(
    "/gold/watermarks/{source_id}",
    response_model=GoldWatermarkRead,
    summary="Retrieve persistent watermark for a specific source",
)
def get_gold_watermark_for_source(
    source_id: int,
    db: DbSession,
) -> GoldWatermarkRead:
    """Retrieves high watermark for a specific source."""
    repo = GoldRepository(db)
    watermark = repo.get_watermark_for_source(source_id)
    if not watermark:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Watermark for source ID '{source_id}' not found.",
        )
    return GoldWatermarkRead.model_validate(watermark)


# ----------------------------------------------------------------------------
# 4. Gold Analytical Datasets
# ----------------------------------------------------------------------------


@router.get(
    "/gold/inventory",
    response_model=GoldInventoryListResponse,
    summary="Query curated inventory analytics",
)
def get_gold_inventory(
    db: DbSession,
    warehouse: Annotated[
        str | None, Query(description="Filter by warehouse location")
    ] = None,
    sku: Annotated[str | None, Query(description="Search by SKU substring")] = None,
    source_id: Annotated[int | None, Query(description="Filter by source ID")] = None,
    skip: Annotated[int, Query(ge=0, description="Records to skip")] = 0,
    limit: Annotated[int, Query(ge=1, le=100, description="Page limit")] = 50,
) -> GoldInventoryListResponse:
    """Queries deduplicated inventory records with quantity, price, and value."""
    repo = GoldRepository(db)
    items, total = repo.list_inventory(
        warehouse=warehouse,
        sku=sku,
        source_id=source_id,
        skip=skip,
        limit=limit,
    )
    return GoldInventoryListResponse(
        items=[GoldInventoryItemRead.model_validate(i) for i in items],
        total=total,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/gold/supplier-performance",
    response_model=GoldSupplierListResponse,
    summary="Query aggregated supplier and source performance benchmarks",
)
def get_gold_supplier_performance(
    db: DbSession,
) -> GoldSupplierListResponse:
    """Queries supplier performance benchmarks, pass rates, and totals."""
    repo = GoldRepository(db)
    items = repo.list_supplier_performance()
    return GoldSupplierListResponse(
        items=[GoldSupplierPerformanceRead.model_validate(i) for i in items],
        total=len(items),
    )


@router.get(
    "/gold/sales-analytics",
    response_model=GoldSalesListResponse,
    summary="Query product sales, volumes, and revenue analytics",
)
def get_gold_sales_analytics(
    db: DbSession,
    sku: Annotated[str | None, Query(description="Search by SKU substring")] = None,
    source_id: Annotated[int | None, Query(description="Filter by source ID")] = None,
    skip: Annotated[int, Query(ge=0, description="Records to skip")] = 0,
    limit: Annotated[int, Query(ge=1, le=100, description="Page limit")] = 50,
) -> GoldSalesListResponse:
    """Queries aggregated product sales revenue, unit volumes, and average prices."""
    repo = GoldRepository(db)
    items, total = repo.list_sales_summary(
        sku=sku,
        source_id=source_id,
        skip=skip,
        limit=limit,
    )
    return GoldSalesListResponse(
        items=[GoldSalesSummaryRead.model_validate(i) for i in items],
        total=total,
        skip=skip,
        limit=limit,
    )
