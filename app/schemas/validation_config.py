"""Schemas for source-specific data quality validation configuration."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

SupportedFieldType = Literal[
    "string", "integer", "number", "boolean", "date", "datetime"
]


class FieldRuleConfig(BaseModel):
    """Validation and normalisation rules for a specific field."""

    model_config = ConfigDict(extra="forbid")

    type: SupportedFieldType = Field(
        ...,
        description="Target standard data type for the field.",
    )
    required: bool = Field(
        default=False,
        description="Whether the field must be present in the raw record.",
    )
    nullable: bool = Field(
        default=True,
        description="Whether the field may contain null/None values.",
    )
    min: float | int | None = Field(
        default=None,
        description="Minimum allowed numeric value for integer/number types.",
    )
    max: float | int | None = Field(
        default=None,
        description="Maximum allowed numeric value for integer/number types.",
    )
    min_length: int | None = Field(
        default=None,
        ge=0,
        description="Minimum allowed character length for string types.",
    )
    max_length: int | None = Field(
        default=None,
        ge=0,
        description="Maximum allowed character length for string types.",
    )
    allowed_values: list[Any] | None = Field(
        default=None,
        description="Explicit allowed value enum for the field.",
    )
    trim: bool = Field(
        default=False,
        description="Whether string values should be trimmed of whitespace.",
    )

    @model_validator(mode="after")
    def validate_rule_compatibility(self) -> "FieldRuleConfig":
        """Ensures rule attributes are compatible with the declared field type."""
        # Range constraints only apply to integer and number
        if self.min is not None and self.type not in ("integer", "number"):
            raise ValueError(
                f"Rule 'min' is not applicable to field type '{self.type}'."
            )
        if self.max is not None and self.type not in ("integer", "number"):
            raise ValueError(
                f"Rule 'max' is not applicable to field type '{self.type}'."
            )
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError(
                f"Rule 'min' ({self.min}) cannot be greater than 'max' ({self.max})."
            )

        # String length constraints only apply to string
        if self.min_length is not None and self.type != "string":
            raise ValueError(
                f"Rule 'min_length' is not applicable to field type '{self.type}'."
            )
        if self.max_length is not None and self.type != "string":
            raise ValueError(
                f"Rule 'max_length' is not applicable to field type '{self.type}'."
            )
        if (
            self.min_length is not None
            and self.max_length is not None
            and self.min_length > self.max_length
        ):
            raise ValueError(
                f"Rule 'min_length' ({self.min_length}) cannot be greater than "
                f"'max_length' ({self.max_length})."
            )

        # Trim only applies to string
        if self.trim and self.type != "string":
            raise ValueError(
                f"Rule 'trim' is not applicable to field type '{self.type}'."
            )

        return self


class ValidationConfig(BaseModel):
    """Source-level validation configuration defining schema and rules."""

    model_config = ConfigDict(extra="forbid")

    version: int = Field(
        default=1,
        ge=1,
        description="Validation configuration format version.",
    )
    fields: dict[str, FieldRuleConfig] = Field(
        default_factory=dict,
        description="Mapping of field names to their validation rule definitions.",
    )

    @model_validator(mode="after")
    def validate_field_names(self) -> "ValidationConfig":
        """Ensures field names are non-empty strings."""
        for field_name in self.fields:
            if not field_name.strip():
                raise ValueError("Field names in validation_config cannot be empty.")
        return self
