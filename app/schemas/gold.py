"""Pydantic schemas for Milestone 7 Gold layer data, runs, and analytics."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class GoldProcessRequest(BaseModel):
    """Optional parameters for triggering incremental Gold processing."""

    lookback_window: int = Field(
        default=0,
        ge=0,
        description="Optional record lookback count for late-arriving records.",
    )


class GoldWatermarkRead(BaseModel):
    """Schema for persistent watermark progress."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    source_id: int
    last_processed_silver_id: int
    last_event_time: datetime | None = None
    records_processed_total: int
    created_at: datetime
    updated_at: datetime


class GoldProcessingRunRead(BaseModel):
    """Schema for Gold layer incremental processing execution telemetry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    run_id: uuid.UUID
    source_id: int | None = None
    batch_id: int | None = None
    status: str
    records_considered: int
    records_inserted: int
    records_updated: int
    records_skipped: int
    records_failed: int
    watermark_before: int | None = None
    watermark_after: int | None = None
    started_at: datetime
    completed_at: datetime | None = None
    error_message: str | None = None


class GoldInventoryItemRead(BaseModel):
    """Schema for curated Gold inventory analytical entity."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    source_id: int
    warehouse: str
    sku: str
    product_name: str | None = None
    available_quantity: int
    unit_price: float
    total_value: float
    last_silver_record_id: int
    batch_id: int
    last_updated_at: datetime


class GoldSupplierPerformanceRead(BaseModel):
    """Schema for aggregated supplier and source performance metrics."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    source_id: int
    source_name: str
    total_records: int
    valid_records: int
    rejected_records: int
    quality_pass_rate: float
    last_processed_at: datetime


class GoldSalesSummaryRead(BaseModel):
    """Schema for aggregated product sales and revenue analytics."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    source_id: int
    sku: str
    product_name: str | None = None
    total_quantity: int
    total_revenue: float
    transaction_count: int
    avg_unit_price: float
    last_transaction_at: datetime


class GoldInventoryListResponse(BaseModel):
    """Paginated response for curated inventory analytics."""

    items: list[GoldInventoryItemRead]
    total: int
    skip: int
    limit: int


class GoldRunsListResponse(BaseModel):
    """Paginated response for Gold processing run history."""

    runs: list[GoldProcessingRunRead]
    total: int
    skip: int
    limit: int


class GoldSalesListResponse(BaseModel):
    """Paginated response for product sales summaries."""

    items: list[GoldSalesSummaryRead]
    total: int
    skip: int
    limit: int


class GoldSupplierListResponse(BaseModel):
    """Response containing supplier and source performance benchmarks."""

    items: list[GoldSupplierPerformanceRead]
    total: int
