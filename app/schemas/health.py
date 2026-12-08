from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    """Schema for application liveness health-check responses."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "status": "healthy",
                "environment": "development",
                "version": "0.1.0",
                "timestamp": "2026-11-14T04:30:00Z",
            }
        }
    )

    status: str = Field(default="healthy", description="Application status")
    environment: str = Field(..., description="Current deployment environment")
    version: str = Field(..., description="Application semantic version")
    timestamp: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        description="UTC server timestamp",
    )
