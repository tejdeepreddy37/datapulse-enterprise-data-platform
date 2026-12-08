"""Schemas for Data Quality runs, Silver records, and Rejected records."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class RejectionReason(BaseModel):
    """Structured detail of a rule violation causing record rejection."""

    field: str = Field(..., description="Target field that failed validation.")
    error_code: str = Field(..., description="Machine-readable error identifier.")
    message: str = Field(..., description="Human-readable explanation of error.")
    original_value: Any | None = Field(
        default=None,
        description="Original value from raw record, redacted if sensitive.",
    )


class QualityRunRead(BaseModel):
    """Schema representing the status and diagnostics of a Data Quality execution."""

    model_config = ConfigDict(from_attributes=True)

    id: int = Field(..., description="Internal run ID.")
    run_id: uuid.UUID = Field(..., description="Public unique UUID for the run.")
    batch_id: uuid.UUID = Field(..., description="Associated IngestionBatch UUID.")
    status: str = Field(..., description="Lifecycle status (running/succeeded/failed).")
    records_examined: int = Field(
        ..., ge=0, description="Total Bronze records evaluated."
    )
    records_valid: int = Field(
        ..., ge=0, description="Total records validated and stored in Silver."
    )
    records_rejected: int = Field(..., ge=0, description="Total records rejected.")
    started_at: datetime = Field(..., description="UTC timestamp when run started.")
    completed_at: datetime | None = Field(
        default=None, description="UTC timestamp when run finished."
    )
    error_message: str | None = Field(
        default=None, description="Sanitized error description on run failure."
    )
    summary: dict[str, Any] = Field(
        default_factory=dict, description="Summary diagnostics and metrics."
    )


class SilverRecordRead(BaseModel):
    """Schema for a standardised, validated record persisted in the Silver layer."""

    model_config = ConfigDict(from_attributes=True)

    id: int = Field(..., description="Internal Silver record sequence ID.")
    batch_id: uuid.UUID = Field(..., description="Owning batch public UUID.")
    bronze_record_id: int = Field(
        ..., description="Reference ID of originating Bronze record."
    )
    record_index: int = Field(
        ..., ge=0, description="Zero-based record index preserved from Bronze."
    )
    standardized_data: dict[str, Any] = Field(
        ..., description="Standardised, validated record structure."
    )
    created_at: datetime = Field(..., description="UTC creation timestamp.")


class RejectedRecordRead(BaseModel):
    """Schema for an invalid record rejected during Data Quality validation."""

    model_config = ConfigDict(from_attributes=True)

    id: int = Field(..., description="Internal Rejected record sequence ID.")
    batch_id: uuid.UUID = Field(..., description="Owning batch public UUID.")
    bronze_record_id: int = Field(
        ..., description="Reference ID of originating Bronze record."
    )
    record_index: int = Field(
        ..., ge=0, description="Zero-based record index preserved from Bronze."
    )
    rejection_reasons: list[RejectionReason] = Field(
        ..., description="Structured reasons detailing validation failures."
    )
    rejected_at: datetime = Field(..., description="UTC rejection timestamp.")
