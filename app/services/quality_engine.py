"""Data Quality validation engine evaluating Bronze records."""

import math
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any

from app.schemas.validation_config import FieldRuleConfig, ValidationConfig

SENSITIVE_KEYWORD_PATTERN = re.compile(
    r"(token|key|secret|password|auth|credential)",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ValidationErrorDetail:
    """Actionable validation error for an invalid record field."""

    field: str
    error_code: str
    message: str
    original_value: Any | None

    def to_dict(self) -> dict[str, Any]:
        """Serializes error to dictionary format."""
        return {
            "field": self.field,
            "error_code": self.error_code,
            "message": self.message,
            "original_value": self.original_value,
        }


@dataclass
class RecordValidationResult:
    """Outcome of validating a single Bronze record."""

    is_valid: bool
    standardized_data: dict[str, Any] = field(default_factory=dict)
    errors: list[ValidationErrorDetail] = field(default_factory=list)


class DataQualityEngine:
    """Pure validation and normalisation engine for source records."""

    def __init__(self, config: ValidationConfig | None = None) -> None:
        self.config = config

    def validate_record(self, raw_data: dict[str, Any]) -> RecordValidationResult:
        """Evaluates a raw record dictionary against the configured validation rules."""
        if not self.config or not self.config.fields:
            # Pass-through if no validation rules configured for the data source
            return RecordValidationResult(
                is_valid=True,
                standardized_data=dict(raw_data),
                errors=[],
            )

        standardized: dict[str, Any] = dict(raw_data)
        errors: list[ValidationErrorDetail] = []

        for field_name, rule in self.config.fields.items():
            if field_name not in raw_data:
                if rule.required:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="REQUIRED_FIELD_MISSING",
                            message=f"Field '{field_name}' is required but missing.",
                            original_value=None,
                        )
                    )
                continue

            val = raw_data[field_name]
            safe_val = self._sanitize_original_value(field_name, val)

            # Nullability evaluation
            is_empty_str = isinstance(val, str) and val == ""
            if val is None or is_empty_str:
                if not rule.nullable:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="NON_NULLABLE_FIELD_NULL",
                            message=f"Field '{field_name}' cannot be null or empty.",
                            original_value=safe_val,
                        )
                    )
                    continue
                # If nullable and value is null, preserve as None
                standardized[field_name] = None
                continue

            # Validate and normalise field value according to declared type
            normalized_val, field_errors = self._validate_and_normalize_field(
                field_name=field_name,
                val=val,
                safe_val=safe_val,
                rule=rule,
            )

            if field_errors:
                errors.extend(field_errors)
            else:
                standardized[field_name] = normalized_val

        return RecordValidationResult(
            is_valid=len(errors) == 0,
            standardized_data=standardized if len(errors) == 0 else {},
            errors=errors,
        )

    def _sanitize_original_value(self, field_name: str, val: Any) -> Any:
        """Redacts original value if field name contains sensitive security keywords."""
        if SENSITIVE_KEYWORD_PATTERN.search(field_name):
            return "***REDACTED***"
        if isinstance(val, (int, float, bool, str)) or val is None:
            return val
        return str(val)

    def _validate_and_normalize_field(
        self,
        field_name: str,
        val: Any,
        safe_val: Any,
        rule: FieldRuleConfig,
    ) -> tuple[Any, list[ValidationErrorDetail]]:
        """Validates type, constraints, and applies standard normalisation."""
        errors: list[ValidationErrorDetail] = []
        normalized: Any = val

        if rule.type == "string":
            if not isinstance(val, str):
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=f"Field '{field_name}' must be a string.",
                        original_value=safe_val,
                    )
                )
                return val, errors

            if rule.trim:
                normalized = val.strip()

            if rule.min_length is not None and len(normalized) < rule.min_length:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="MIN_LENGTH_VIOLATION",
                        message=(
                            f"Field '{field_name}' length ({len(normalized)}) is "
                            f"less than minimum allowed length ({rule.min_length})."
                        ),
                        original_value=safe_val,
                    )
                )

            if rule.max_length is not None and len(normalized) > rule.max_length:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="MAX_LENGTH_VIOLATION",
                        message=(
                            f"Field '{field_name}' length ({len(normalized)}) exceeds "
                            f"maximum allowed length ({rule.max_length})."
                        ),
                        original_value=safe_val,
                    )
                )

        elif rule.type == "integer":
            if isinstance(val, bool):
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=(
                            f"Field '{field_name}' must be an integer, not boolean."
                        ),
                        original_value=safe_val,
                    )
                )
                return val, errors

            parsed_int: int | None = None
            if isinstance(val, int):
                parsed_int = val
            elif isinstance(val, float):
                if val.is_integer():
                    parsed_int = int(val)
                else:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="TYPE_MISMATCH",
                            message=(
                                f"Field '{field_name}' float value has fractional part."
                            ),
                            original_value=safe_val,
                        )
                    )
                    return val, errors
            elif isinstance(val, str):
                try:
                    parsed_int = int(val.strip())
                except ValueError:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="TYPE_MISMATCH",
                            message=(
                                f"Field '{field_name}' cannot be parsed as integer."
                            ),
                            original_value=safe_val,
                        )
                    )
                    return val, errors
            else:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=f"Field '{field_name}' must be an integer.",
                        original_value=safe_val,
                    )
                )
                return val, errors

            normalized = parsed_int
            if rule.min is not None and normalized < rule.min:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="MIN_VALUE_VIOLATION",
                        message=(
                            f"Field '{field_name}' value ({normalized}) is below "
                            f"minimum allowed value ({rule.min})."
                        ),
                        original_value=safe_val,
                    )
                )

            if rule.max is not None and normalized > rule.max:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="MAX_VALUE_VIOLATION",
                        message=(
                            f"Field '{field_name}' value ({normalized}) exceeds "
                            f"maximum allowed value ({rule.max})."
                        ),
                        original_value=safe_val,
                    )
                )

        elif rule.type == "number":
            if isinstance(val, bool):
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=f"Field '{field_name}' must be a number, not boolean.",
                        original_value=safe_val,
                    )
                )
                return val, errors

            parsed_num: float | None = None
            if isinstance(val, (int, float)):
                if math.isnan(val) or math.isinf(val):
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="TYPE_MISMATCH",
                            message=f"Field '{field_name}' cannot be NaN or Infinity.",
                            original_value=safe_val,
                        )
                    )
                    return val, errors
                parsed_num = float(val)
            elif isinstance(val, str):
                try:
                    num = float(val.strip())
                    if math.isnan(num) or math.isinf(num):
                        raise ValueError("NaN/Inf")
                    parsed_num = num
                except ValueError:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="TYPE_MISMATCH",
                            message=f"Field '{field_name}' cannot be parsed as number.",
                            original_value=safe_val,
                        )
                    )
                    return val, errors
            else:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=f"Field '{field_name}' must be a numeric value.",
                        original_value=safe_val,
                    )
                )
                return val, errors

            normalized = parsed_num
            if rule.min is not None and normalized < rule.min:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="MIN_VALUE_VIOLATION",
                        message=(
                            f"Field '{field_name}' value ({normalized}) is below "
                            f"minimum allowed value ({rule.min})."
                        ),
                        original_value=safe_val,
                    )
                )

            if rule.max is not None and normalized > rule.max:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="MAX_VALUE_VIOLATION",
                        message=(
                            f"Field '{field_name}' value ({normalized}) exceeds "
                            f"maximum allowed value ({rule.max})."
                        ),
                        original_value=safe_val,
                    )
                )

        elif rule.type == "boolean":
            if isinstance(val, bool):
                normalized = val
            elif isinstance(val, str):
                s = val.strip().lower()
                if s in ("true", "1", "yes", "t"):
                    normalized = True
                elif s in ("false", "0", "no", "f"):
                    normalized = False
                else:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="TYPE_MISMATCH",
                            message=(
                                f"Field '{field_name}' cannot be parsed as boolean."
                            ),
                            original_value=safe_val,
                        )
                    )
                    return val, errors
            elif isinstance(val, int) and val in (0, 1):
                normalized = bool(val)
            else:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=f"Field '{field_name}' must be a boolean value.",
                        original_value=safe_val,
                    )
                )
                return val, errors

        elif rule.type == "date":
            if isinstance(val, date) and not isinstance(val, datetime):
                normalized = val.isoformat()
            elif isinstance(val, datetime):
                normalized = val.date().isoformat()
            elif isinstance(val, str):
                try:
                    parsed_date = datetime.strptime(val.strip(), "%Y-%m-%d").date()
                    normalized = parsed_date.isoformat()
                except ValueError:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="TYPE_MISMATCH",
                            message=(
                                f"Field '{field_name}' must be a date in YYYY-MM-DD "
                                "format."
                            ),
                            original_value=safe_val,
                        )
                    )
                    return val, errors
            else:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=(
                            f"Field '{field_name}' must be a date in YYYY-MM-DD format."
                        ),
                        original_value=safe_val,
                    )
                )
                return val, errors

        elif rule.type == "datetime":
            if isinstance(val, datetime):
                normalized = val.isoformat()
            elif isinstance(val, str):
                try:
                    parsed_dt = datetime.fromisoformat(val.strip())
                    normalized = parsed_dt.isoformat()
                except ValueError:
                    errors.append(
                        ValidationErrorDetail(
                            field=field_name,
                            error_code="TYPE_MISMATCH",
                            message=(
                                f"Field '{field_name}' must be an ISO-8601 datetime."
                            ),
                            original_value=safe_val,
                        )
                    )
                    return val, errors
            else:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="TYPE_MISMATCH",
                        message=f"Field '{field_name}' must be an ISO-8601 datetime.",
                        original_value=safe_val,
                    )
                )
                return val, errors

        # Allowed values constraint check
        if rule.allowed_values is not None:
            if normalized not in rule.allowed_values:
                errors.append(
                    ValidationErrorDetail(
                        field=field_name,
                        error_code="ALLOWED_VALUE_VIOLATION",
                        message=(
                            f"Field '{field_name}' value '{normalized}' is not in "
                            f"allowed values: {rule.allowed_values}."
                        ),
                        original_value=safe_val,
                    )
                )

        return normalized, errors
