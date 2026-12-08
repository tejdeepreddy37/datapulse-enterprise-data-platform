from datetime import datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from app.schemas.validation_config import ValidationConfig


class DataSourceBase(BaseModel):
    """Shared attributes for data source representations."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=255,
        description="Descriptive identifier for the data source",
    )
    source_type: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Protocol of data source (e.g., kafka, postgresql)",
    )

    @field_validator("name", "source_type", mode="before")
    @classmethod
    def strip_and_validate_non_empty(cls, v: str) -> str:
        if isinstance(v, str):
            stripped = v.strip()
            if not stripped:
                raise ValueError("Value cannot be empty or whitespace only.")
            return stripped
        return v


class DataSourceCreate(DataSourceBase):
    """Schema for creating a new data source."""

    validation_config: ValidationConfig | None = Field(
        default=None,
        description="Optional source-level data quality validation configuration.",
    )


class DataSourceUpdate(BaseModel):
    """Schema for partially updating an existing data source."""

    name: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
        description="Updated name for the data source",
    )
    source_type: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
        description="Updated protocol/type for the data source",
    )
    validation_config: ValidationConfig | None = Field(
        default=None,
        description="Updated validation configuration for the data source.",
    )

    @field_validator("name", "source_type", mode="before")
    @classmethod
    def reject_explicit_null_and_trim(cls, v: str | None) -> str | None:
        if v is None:
            raise ValueError(
                "Field cannot be null. To leave unchanged, omit the field."
            )
        if isinstance(v, str):
            stripped = v.strip()
            if not stripped:
                raise ValueError("Field cannot be empty or whitespace only.")
            return stripped
        return v

    @model_validator(mode="after")
    def check_at_least_one_field_present(self) -> "DataSourceUpdate":
        if not self.model_fields_set:
            raise ValueError(
                "At least one field ('name', 'source_type', or "
                "'validation_config') must be provided."
            )
        return self


class DataSourceResponse(BaseModel):
    """Schema for serialized data source responses."""

    model_config = ConfigDict(from_attributes=True)

    id: int = Field(..., description="Unique data source identifier")
    name: str = Field(..., description="Data source name")
    source_type: str = Field(..., description="Data source protocol/type")
    is_active: bool = Field(..., description="Operational status of source")
    validation_config: ValidationConfig | None = Field(
        default=None, description="Source validation configuration if defined"
    )
    created_at: datetime = Field(..., description="UTC creation timestamp")
