"""Schemas for data ingestion requests and normalized responses."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class RestApiIngestParams(BaseModel):
    """Execution parameters for REST API source ingestion."""

    model_config = ConfigDict(extra="forbid")

    endpoint_url: str = Field(
        ...,
        description=(
            "Target REST API endpoint URL (must be HTTPS by default, "
            "no internal/private hosts)."
        ),
        min_length=1,
    )
    method: Literal["GET", "POST"] = Field(
        default="GET",
        description="HTTP method to use when querying the upstream REST API.",
    )
    headers: dict[str, str] = Field(
        default_factory=dict,
        description=(
            "Optional HTTP headers (sensitive headers will be redacted from metadata)."
        ),
    )
    params: dict[str, Any] = Field(
        default_factory=dict,
        description="Optional query parameters appended to the target URL.",
    )
    body: dict[str, Any] | None = Field(
        default=None,
        description="Optional JSON request body sent with POST requests.",
    )
    data_key: str | None = Field(
        default=None,
        description=(
            "Optional key in upstream JSON object containing the record array. "
            "If omitted, standard envelopes ('data', 'items', 'records', 'results') "
            "or a root list will be parsed."
        ),
    )


class IngestionResult(BaseModel):
    """Standardized response contract for successful data ingestion.

    Failures raise appropriate HTTP exceptions and are never returned as failed results.
    """

    model_config = ConfigDict(from_attributes=True)

    batch_id: uuid.UUID = Field(..., description="Assigned public batch UUID.")
    source_id: int = Field(..., description="ID of the registered data source.")
    source_name: str = Field(..., description="Name of the data source.")
    source_type: str = Field(
        ...,
        description="Type of source connector (e.g., 'csv', 'rest').",
    )
    status: Literal["success"] = Field(
        default="success",
        description=(
            "Ingestion outcome status. Milestone 5 represents successful persistence."
        ),
    )
    records_count: int = Field(
        ...,
        description="Total number of records extracted.",
        ge=0,
    )
    records_stored: int = Field(
        ...,
        description="Total number of records stored in Bronze layer.",
        ge=0,
    )
    records: list[dict[str, Any]] = Field(
        ...,
        description="Extracted records as JSON dictionaries.",
    )
    execution_duration_ms: float = Field(
        ...,
        description="Time taken to extract and normalize the payload in milliseconds.",
        ge=0.0,
    )
    bytes_received: int = Field(..., description="Total raw bytes received.", ge=0)
    extracted_at: datetime = Field(..., description="UTC timestamp of extraction.")
    metadata: dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "Contextual extraction metadata (delimiters, skipped blank rows, etc.)."
        ),
    )
