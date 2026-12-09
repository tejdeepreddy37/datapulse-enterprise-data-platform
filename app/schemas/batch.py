import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from app.schemas.data_source import DataSourceResponse
from app.schemas.quality import QualityRunRead, RejectionReason


class BatchRead(BaseModel):
    """Schema for listing and summary representation of an ingestion batch."""

    model_config = ConfigDict(from_attributes=True)

    batch_id: uuid.UUID = Field(..., description="Globally unique batch identifier.")
    source_id: int = Field(..., description="ID of the registered data source.")
    status: Literal["running", "succeeded", "failed"] = Field(
        ..., description="Current lifecycle status."
    )
    records_received: int = Field(
        ..., ge=0, description="Total records extracted by adapter."
    )
    records_stored: int = Field(
        ..., ge=0, description="Total records persisted in Bronze storage."
    )
    bytes_received: int = Field(
        ..., ge=0, description="Raw payload bytes read or received."
    )
    started_at: datetime = Field(..., description="UTC start timestamp.")
    completed_at: datetime | None = Field(None, description="UTC completion timestamp.")
    created_at: datetime = Field(..., description="Database creation timestamp.")


class BatchDetailRead(BatchRead):
    """Schema for detailed inspection of an ingestion batch including diagnostics."""

    error_message: str | None = Field(
        None, description="Sanitized failure diagnostic message."
    )
    metadata: dict[str, Any] = Field(
        default_factory=dict,
        validation_alias=AliasChoices("batch_metadata", "metadata"),
        serialization_alias="metadata",
        description="Sanitized extraction and ingestion metadata.",
    )


class BronzeRecordRead(BaseModel):
    """Schema for raw Bronze records with source and batch traceability."""

    model_config = ConfigDict(from_attributes=True)

    id: int = Field(..., description="Internal record sequence identifier.")
    batch_id: uuid.UUID = Field(..., description="Owning batch public UUID.")
    source_id: int = Field(
        ..., description="Owning data source ID (resolved via batch relationship)."
    )
    record_index: int = Field(
        ..., ge=0, description="Zero-based index within the batch."
    )
    raw_data: dict[str, Any] = Field(
        ..., description="Parsed raw extracted record data structure."
    )
    ingested_at: datetime = Field(..., description="UTC ingestion timestamp.")


class RecordLineageItem(BaseModel):
    """Per-record end-to-end provenance across Bronze, Silver/Quarantine, and Gold."""

    bronze_record_id: int
    record_index: int = Field(..., ge=0)
    raw_data: dict[str, Any]
    ingested_at: datetime
    outcome: Literal["promoted", "quarantined", "pending"]
    silver_record_id: int | None = None
    standardized_data: dict[str, Any] | None = None
    rejected_record_id: int | None = None
    rejection_reasons: list[RejectionReason] = Field(default_factory=list)
    gold_inventory_item_id: int | None = None
    gold_sales_contribution_id: int | None = None
    promoted_to_gold: bool = False


class BatchLineageResponse(BaseModel):
    """Complete persisted lineage graph for a batch without N+1 lookups."""

    batch: BatchDetailRead
    source: DataSourceResponse
    quality_run: QualityRunRead | None = None
    total_records: int = Field(..., ge=0)
    skip: int = Field(..., ge=0)
    limit: int = Field(..., ge=1)
    records: list[RecordLineageItem]
