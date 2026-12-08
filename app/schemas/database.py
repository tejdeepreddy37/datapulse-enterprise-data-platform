from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, Field


class DatabaseHealthResponse(BaseModel):
    """Schema for database readiness health-check responses."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "status": "healthy",
                "database": "connected",
                "timestamp": "2026-11-14T05:00:00Z",
            }
        }
    )

    status: str = Field(..., description="Readiness status ('healthy' or 'unhealthy')")
    database: str = Field(
        ...,
        description="Database connectivity status ('connected' or 'unavailable')",
    )
    timestamp: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        description="UTC server timestamp",
    )
