"""Comprehensive tests for Milestone 6: Data Quality and Silver Layer."""

import io
import uuid
from datetime import UTC, datetime
from typing import Any
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.bronze_record import BronzeRecord
from app.models.data_quality_run import DataQualityRun
from app.models.data_source import DataSource
from app.models.ingestion_batch import IngestionBatch
from app.models.rejected_record import RejectedRecord
from app.models.silver_record import SilverRecord
from app.repositories.batch import BatchRepository
from app.repositories.quality import QualityRepository
from app.schemas.validation_config import FieldRuleConfig, ValidationConfig
from app.services.quality_engine import DataQualityEngine
from app.services.quality_service import DataQualityService


def _create_source(
    db: Session,
    name: str = "Test Quality Source",
    source_type: str = "csv",
    validation_config: dict[str, Any] | None = None,
) -> DataSource:
    """Helper to persist a test DataSource."""
    source = DataSource(
        name=name,
        source_type=source_type,
        is_active=True,
        validation_config=validation_config,
    )
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


def _create_succeeded_batch(
    db: Session,
    source_id: int,
    records: list[dict[str, Any]],
) -> tuple[IngestionBatch, list[BronzeRecord]]:
    """Helper to create a succeeded IngestionBatch with Bronze records."""
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source_id,
        status="succeeded",
        records_received=len(records),
        records_stored=len(records),
        bytes_received=100,
        started_at=now,
        completed_at=now,
        error_message=None,
    )
    batch_repo = BatchRepository(db)
    batch_repo.create_batch(batch)
    db.commit()
    db.refresh(batch)

    batch_repo.bulk_create_records(batch.id, records)
    bronze_records = batch_repo.list_records_for_batch(
        batch.id, limit=len(records) + 10
    )
    return batch, bronze_records


# ============================================================================
# 1. Validation Configuration Schema Tests
# ============================================================================


def test_valid_validation_config_schema() -> None:
    """Valid configuration parses correctly with all supported data types."""
    cfg = ValidationConfig(
        version=1,
        fields={
            "vendor_id": FieldRuleConfig(
                type="string", required=True, nullable=False, trim=True
            ),
            "quantity": FieldRuleConfig(
                type="integer", required=True, nullable=False, min=0, max=1000
            ),
            "unit_price": FieldRuleConfig(
                type="number", required=True, nullable=False, min=0.0
            ),
            "is_active": FieldRuleConfig(type="boolean", required=False),
            "order_date": FieldRuleConfig(type="date", required=False),
            "created_at": FieldRuleConfig(type="datetime", required=False),
            "status": FieldRuleConfig(
                type="string",
                required=True,
                allowed_values=["pending", "shipped"],
            ),
        },
    )
    assert cfg.version == 1
    assert len(cfg.fields) == 7
    assert cfg.fields["vendor_id"].trim is True
    assert cfg.fields["quantity"].min == 0


def test_invalid_rule_constraints_rejected() -> None:
    """Incompatible rule combinations are rejected by Pydantic validator."""
    # min on string
    with pytest.raises(ValueError, match="Rule 'min' is not applicable"):
        FieldRuleConfig(type="string", min=10)

    # min_length on integer
    with pytest.raises(ValueError, match="Rule 'min_length' is not applicable"):
        FieldRuleConfig(type="integer", min_length=2)

    # trim on integer
    with pytest.raises(ValueError, match="Rule 'trim' is not applicable"):
        FieldRuleConfig(type="integer", trim=True)

    # min > max
    with pytest.raises(ValueError, match="cannot be greater than 'max'"):
        FieldRuleConfig(type="integer", min=100, max=10)

    # min_length > max_length
    with pytest.raises(ValueError, match="cannot be greater than 'max_length'"):
        FieldRuleConfig(type="string", min_length=20, max_length=5)

    # Empty field name in config
    with pytest.raises(ValueError, match="cannot be empty"):
        ValidationConfig(fields={"   ": FieldRuleConfig(type="string")})


def test_source_crud_with_validation_config(client: TestClient) -> None:
    """DataSource API properly creates, retrieves, and patches validation_config."""
    config_payload = {
        "version": 1,
        "fields": {
            "sku": {"type": "string", "required": True, "trim": True},
            "price": {"type": "number", "required": True, "min": 0},
        },
    }

    # 1. Create with validation_config
    res = client.post(
        "/api/v1/sources",
        json={
            "name": "Configured Source",
            "source_type": "csv",
            "validation_config": config_payload,
        },
    )
    assert res.status_code == 201
    source_data = res.json()
    source_id = source_data["id"]
    assert source_data["validation_config"]["version"] == 1
    assert "sku" in source_data["validation_config"]["fields"]

    # 2. Get source
    res_get = client.get(f"/api/v1/sources/{source_id}")
    assert res_get.status_code == 200
    assert res_get.json()["validation_config"]["fields"]["sku"]["trim"] is True

    # 3. Patch validation_config
    updated_config = {
        "version": 2,
        "fields": {
            "sku": {"type": "string", "required": True},
            "quantity": {"type": "integer", "min": 1},
        },
    }
    res_patch = client.patch(
        f"/api/v1/sources/{source_id}",
        json={"validation_config": updated_config},
    )
    assert res_patch.status_code == 200
    assert res_patch.json()["validation_config"]["version"] == 2
    assert "quantity" in res_patch.json()["validation_config"]["fields"]


# ============================================================================
# 2. Validation Engine Unit Tests
# ============================================================================


def test_engine_valid_record_normalisation() -> None:
    """Engine correctly converts and normalises valid record values."""
    config = ValidationConfig(
        version=1,
        fields={
            "sku": FieldRuleConfig(type="string", required=True, trim=True),
            "qty": FieldRuleConfig(type="integer", required=True, min=1),
            "price": FieldRuleConfig(type="number", required=True, min=0.0),
            "active": FieldRuleConfig(type="boolean", required=True),
            "ship_date": FieldRuleConfig(type="date", required=True),
            "extra_info": FieldRuleConfig(type="string", nullable=True),
        },
    )
    engine = DataQualityEngine(config)
    raw = {
        "sku": "  SKU-001  ",
        "qty": "42",
        "price": "19.95",
        "active": "true",
        "ship_date": "2026-11-15",
        "extra_info": None,
        "unconfigured_meta": "passthrough",
    }
    result = engine.validate_record(raw)
    assert result.is_valid is True
    assert result.errors == []
    assert result.standardized_data["sku"] == "SKU-001"
    assert result.standardized_data["qty"] == 42
    assert result.standardized_data["price"] == 19.95
    assert result.standardized_data["active"] is True
    assert result.standardized_data["ship_date"] == "2026-11-15"
    assert result.standardized_data["extra_info"] is None
    assert result.standardized_data["unconfigured_meta"] == "passthrough"


def test_engine_missing_required_field_rejected() -> None:
    """Missing required field triggers REQUIRED_FIELD_MISSING rejection."""
    config = ValidationConfig(
        version=1,
        fields={
            "product_id": FieldRuleConfig(type="string", required=True),
        },
    )
    engine = DataQualityEngine(config)
    result = engine.validate_record({"name": "Chair"})
    assert result.is_valid is False
    assert len(result.errors) == 1
    assert result.errors[0].error_code == "REQUIRED_FIELD_MISSING"
    assert result.errors[0].field == "product_id"


def test_engine_non_nullable_null_rejected() -> None:
    """Null in non-nullable field triggers NON_NULLABLE_FIELD_NULL."""
    config = ValidationConfig(
        version=1,
        fields={
            "name": FieldRuleConfig(type="string", required=True, nullable=False),
        },
    )
    engine = DataQualityEngine(config)
    res_none = engine.validate_record({"name": None})
    assert res_none.is_valid is False
    assert res_none.errors[0].error_code == "NON_NULLABLE_FIELD_NULL"

    res_empty = engine.validate_record({"name": ""})
    assert res_empty.is_valid is False
    assert res_empty.errors[0].error_code == "NON_NULLABLE_FIELD_NULL"


def test_engine_type_mismatches_rejected() -> None:
    """Invalid types trigger TYPE_MISMATCH errors with actionable reasons."""
    config = ValidationConfig(
        version=1,
        fields={
            "int_val": FieldRuleConfig(type="integer"),
            "num_val": FieldRuleConfig(type="number"),
            "bool_val": FieldRuleConfig(type="boolean"),
            "date_val": FieldRuleConfig(type="date"),
        },
    )
    engine = DataQualityEngine(config)

    # Boolean passed as integer is rejected
    res_bool_as_int = engine.validate_record({"int_val": True})
    assert res_bool_as_int.is_valid is False
    assert res_bool_as_int.errors[0].error_code == "TYPE_MISMATCH"

    # String with non-numeric chars
    res_bad_int = engine.validate_record({"int_val": "abc"})
    assert res_bad_int.is_valid is False
    assert res_bad_int.errors[0].error_code == "TYPE_MISMATCH"

    # Float with fractional part for integer
    res_frac = engine.validate_record({"int_val": 12.34})
    assert res_frac.is_valid is False
    assert res_frac.errors[0].error_code == "TYPE_MISMATCH"

    # Bad date format
    res_bad_date = engine.validate_record({"date_val": "15-11-2026"})
    assert res_bad_date.is_valid is False
    assert res_bad_date.errors[0].error_code == "TYPE_MISMATCH"


def test_engine_min_max_and_allowed_values() -> None:
    """Violations of numeric range and enum allowed_values are captured."""
    config = ValidationConfig(
        version=1,
        fields={
            "score": FieldRuleConfig(type="integer", min=0, max=100),
            "tier": FieldRuleConfig(
                type="string", allowed_values=["bronze", "silver", "gold"]
            ),
        },
    )
    engine = DataQualityEngine(config)

    # Below min
    res_min = engine.validate_record({"score": -5, "tier": "gold"})
    assert res_min.is_valid is False
    assert res_min.errors[0].error_code == "MIN_VALUE_VIOLATION"

    # Above max
    res_max = engine.validate_record({"score": 105, "tier": "gold"})
    assert res_max.is_valid is False
    assert res_max.errors[0].error_code == "MAX_VALUE_VIOLATION"

    # Not allowed value
    res_tier = engine.validate_record({"score": 50, "tier": "platinum"})
    assert res_tier.is_valid is False
    assert res_tier.errors[0].error_code == "ALLOWED_VALUE_VIOLATION"


def test_engine_sensitive_original_value_redaction() -> None:
    """Original values for sensitive field names are masked in error reports."""
    config = ValidationConfig(
        version=1,
        fields={
            "api_key": FieldRuleConfig(type="string", min_length=10, required=True),
            "auth_token": FieldRuleConfig(type="integer", required=True),
        },
    )
    engine = DataQualityEngine(config)
    res = engine.validate_record({"api_key": "short", "auth_token": "secret123"})
    assert res.is_valid is False
    assert len(res.errors) == 2
    for err in res.errors:
        assert err.original_value == "***REDACTED***"


def test_engine_pass_through_when_no_config() -> None:
    """Without validation_config, records pass through intact."""
    engine = DataQualityEngine(None)
    raw = {"any": "data", "num": 123}
    res = engine.validate_record(raw)
    assert res.is_valid is True
    assert res.standardized_data == raw


# ============================================================================
# 3. Quality Service & Pipeline Integration Tests
# ============================================================================


def test_process_batch_persists_silver_and_rejected_records(
    db_session: Session,
) -> None:
    """Mixed valid and invalid records are partitioned into Silver and Rejected."""
    validation_cfg = {
        "version": 1,
        "fields": {
            "sku": {"type": "string", "required": True, "trim": True},
            "quantity": {"type": "integer", "required": True, "min": 0},
            "unit_price": {"type": "number", "required": True, "min": 0.0},
        },
    }
    source = _create_source(db_session, "Suppliers", "csv", validation_cfg)

    # 3 records: #0 valid, #1 invalid quantity, #2 invalid missing sku
    records = [
        {"sku": "  ITEM-001  ", "quantity": "10", "unit_price": "29.99"},
        {"sku": "ITEM-002", "quantity": "-5", "unit_price": "15.00"},
        {"quantity": "20", "unit_price": "10.00"},
    ]
    batch, bronze_records = _create_succeeded_batch(db_session, source.id, records)

    service = DataQualityService(db_session)
    run = service.process_batch(batch.batch_id)

    # Verify run summary and counts
    assert run.status == "succeeded"
    assert run.records_examined == 3
    assert run.records_valid == 1
    assert run.records_rejected == 2
    assert run.completed_at is not None
    assert run.error_message is None
    assert run.summary["rule_violations"]["MIN_VALUE_VIOLATION"] == 1
    assert run.summary["rule_violations"]["REQUIRED_FIELD_MISSING"] == 1

    # Verify Silver record
    quality_repo = QualityRepository(db_session)
    silver_records = quality_repo.list_silver_records_for_batch(batch.id)
    assert len(silver_records) == 1
    assert silver_records[0].record_index == 0
    assert silver_records[0].bronze_record_id == bronze_records[0].id
    assert silver_records[0].standardized_data["sku"] == "ITEM-001"
    assert silver_records[0].standardized_data["quantity"] == 10

    # Verify Bronze records remain completely untouched (immutable)
    batch_repo = BatchRepository(db_session)
    reloaded_bronze = batch_repo.list_records_for_batch(batch.id)
    assert len(reloaded_bronze) == 3
    assert reloaded_bronze[0].raw_data["sku"] == "  ITEM-001  "

    # Verify Rejected records
    rejected = quality_repo.list_rejected_records_for_batch(batch.id)
    assert len(rejected) == 2
    assert rejected[0].record_index == 1
    assert rejected[0].bronze_record_id == bronze_records[1].id
    assert rejected[0].rejection_reasons[0]["error_code"] == "MIN_VALUE_VIOLATION"

    assert rejected[1].record_index == 2
    assert rejected[1].bronze_record_id == bronze_records[2].id
    assert rejected[1].rejection_reasons[0]["error_code"] == "REQUIRED_FIELD_MISSING"

    # Assert mutual exclusivity: no record index in both Silver and Rejected
    silver_indices = {r.record_index for r in silver_records}
    rejected_indices = {r.record_index for r in rejected}
    assert silver_indices.isdisjoint(rejected_indices)


def test_duplicate_processing_prevented_returns_409(
    db_session: Session,
) -> None:
    """Attempting to process an already succeeded batch raises HTTP 409 Conflict."""
    source = _create_source(db_session, "Once Source", "csv")
    batch, _ = _create_succeeded_batch(db_session, source.id, [{"a": 1}])

    service = DataQualityService(db_session)
    run1 = service.process_batch(batch.batch_id)
    assert run1.status == "succeeded"

    # Second attempt must raise 409
    with pytest.raises(HTTPException) as exc_info:
        service.process_batch(batch.batch_id)
    assert exc_info.value.status_code == 409
    assert "already been successfully processed" in exc_info.value.detail


def test_process_empty_batch_succeeds(
    db_session: Session,
) -> None:
    """Processing an empty batch produces a succeeded run with 0 records."""
    source = _create_source(db_session, "Empty Source", "csv")
    batch, _ = _create_succeeded_batch(db_session, source.id, [])

    service = DataQualityService(db_session)
    run = service.process_batch(batch.batch_id)
    assert run.status == "succeeded"
    assert run.records_examined == 0
    assert run.records_valid == 0
    assert run.records_rejected == 0


def test_process_non_succeeded_batch_raises_400(
    db_session: Session,
) -> None:
    """Attempting to process a running or failed batch raises HTTP 400."""
    source = _create_source(db_session, "Running Source", "csv")
    running_batch = IngestionBatch(
        source_id=source.id,
        status="running",
        started_at=datetime.now(UTC),
    )
    db_session.add(running_batch)
    db_session.commit()

    service = DataQualityService(db_session)
    with pytest.raises(HTTPException) as exc_info:
        service.process_batch(running_batch.batch_id)
    assert exc_info.value.status_code == 400
    assert "expected 'succeeded'" in exc_info.value.detail


def test_process_missing_batch_raises_404(
    db_session: Session,
) -> None:
    """Processing a non-existent batch UUID raises HTTP 404."""
    service = DataQualityService(db_session)
    with pytest.raises(HTTPException) as exc_info:
        service.process_batch(uuid.uuid4())
    assert exc_info.value.status_code == 404


def test_database_failure_rolls_back_and_marks_run_failed(
    db_session: Session,
) -> None:
    """DB exception during Silver insert rolls back and records run as failed."""
    source = _create_source(db_session, "Error Source", "csv")
    batch, _ = _create_succeeded_batch(db_session, source.id, [{"k": "v"}])

    service = DataQualityService(db_session)

    # Patch bulk_create_silver_records to raise an error
    with patch.object(
        QualityRepository,
        "bulk_create_silver_records",
        side_effect=IntegrityError("DB Write Fail", None, Exception("disk error")),
    ):
        with pytest.raises(HTTPException) as exc_info:
            service.process_batch(batch.batch_id)
        assert exc_info.value.status_code == 500

    # Verify run is marked 'failed'
    quality_repo = QualityRepository(db_session)
    runs = db_session.query(DataQualityRun).filter_by(batch_id=batch.id).all()
    assert len(runs) == 1
    assert runs[0].status == "failed"
    assert runs[0].error_message is not None

    # Verify zero Silver and zero Rejected records were committed
    silver = quality_repo.list_silver_records_for_batch(batch.id)
    rejected = quality_repo.list_rejected_records_for_batch(batch.id)
    assert len(silver) == 0
    assert len(rejected) == 0


def test_safe_retry_after_failed_run(
    db_session: Session,
) -> None:
    """Retrying quality processing after a failed run completes cleanly."""
    source = _create_source(db_session, "Retry Source", "csv")
    batch, _ = _create_succeeded_batch(db_session, source.id, [{"col": "val"}])

    service = DataQualityService(db_session)

    # First run fails
    with patch.object(
        QualityRepository,
        "bulk_create_silver_records",
        side_effect=RuntimeError("Transient error"),
    ):
        with pytest.raises(HTTPException):
            service.process_batch(batch.batch_id)

    # Retry without patch succeeds
    retry_run = service.process_batch(batch.batch_id)
    assert retry_run.status == "succeeded"
    assert retry_run.records_valid == 1


# ============================================================================
# 4. API Endpoints Integration Tests
# ============================================================================


def test_api_process_and_query_silver_and_rejected_records(
    client: TestClient, db_session: Session
) -> None:
    """Full API round-trip: process batch, query run, list silver, list rejected."""
    # 1. Ingest CSV data through Milestone 4 endpoint
    source = _create_source(
        db_session,
        "Products API Source",
        "csv",
        validation_config={
            "version": 1,
            "fields": {
                "id": {"type": "integer", "required": True},
                "name": {"type": "string", "required": True, "trim": True},
            },
        },
    )

    csv_data = b"id,name\n1,Widget A\nnot_an_int,Widget B\n"
    ingest_res = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("items.csv", io.BytesIO(csv_data), "text/csv")},
    )
    assert ingest_res.status_code == 200
    batch_uuid = ingest_res.json()["batch_id"]

    # 2. Trigger quality processing via POST /batches/{batch_id}/process
    proc_res = client.post(f"/api/v1/batches/{batch_uuid}/process")
    assert proc_res.status_code == 200
    run_data = proc_res.json()
    assert run_data["status"] == "succeeded"
    assert run_data["records_examined"] == 2
    assert run_data["records_valid"] == 1
    assert run_data["records_rejected"] == 1
    run_uuid = run_data["run_id"]

    # 3. Query run details via GET /quality-runs/{run_id}
    run_detail_res = client.get(f"/api/v1/quality-runs/{run_uuid}")
    assert run_detail_res.status_code == 200
    assert run_detail_res.json()["run_id"] == run_uuid

    # 4. List Silver records via GET /batches/{batch_id}/silver-records
    silver_res = client.get(f"/api/v1/batches/{batch_uuid}/silver-records")
    assert silver_res.status_code == 200
    silver_list = silver_res.json()
    assert len(silver_list) == 1
    assert silver_list[0]["record_index"] == 0
    assert silver_list[0]["standardized_data"]["id"] == 1
    assert silver_list[0]["standardized_data"]["name"] == "Widget A"

    # 5. List Rejected records via GET /batches/{batch_id}/rejected-records
    rejected_res = client.get(f"/api/v1/batches/{batch_uuid}/rejected-records")
    assert rejected_res.status_code == 200
    rejected_list = rejected_res.json()
    assert len(rejected_list) == 1
    assert rejected_list[0]["record_index"] == 1
    rejected_id = rejected_list[0]["id"]
    assert rejected_list[0]["rejection_reasons"][0]["error_code"] == "TYPE_MISMATCH"

    # 6. Get single rejected record detail via GET /rejected-records/{record_id}
    detail_res = client.get(f"/api/v1/rejected-records/{rejected_id}")
    assert detail_res.status_code == 200
    assert detail_res.json()["id"] == rejected_id
    assert detail_res.json()["record_index"] == 1

    # 7. Non-existent IDs return 404
    assert client.get(f"/api/v1/quality-runs/{uuid.uuid4()}").status_code == 404
    assert (
        client.get(f"/api/v1/batches/{uuid.uuid4()}/silver-records").status_code == 404
    )
    assert (
        client.get(f"/api/v1/batches/{uuid.uuid4()}/rejected-records").status_code
        == 404
    )
    assert client.get("/api/v1/rejected-records/999999").status_code == 404


def test_engine_multiple_errors_on_single_record() -> None:
    """A record with multiple violating fields captures all errors."""
    config = ValidationConfig(
        version=1,
        fields={
            "f1": FieldRuleConfig(type="integer", required=True),
            "f2": FieldRuleConfig(type="string", min_length=5, required=True),
            "f3": FieldRuleConfig(type="number", min=10.0, required=True),
        },
    )
    engine = DataQualityEngine(config)
    res = engine.validate_record({"f2": "sh", "f3": 2.0})
    assert res.is_valid is False
    assert len(res.errors) == 3
    error_fields = {e.field for e in res.errors}
    assert error_fields == {"f1", "f2", "f3"}


def test_engine_boolean_parsing_variants() -> None:
    """Boolean type accepts various standard boolean representations."""
    config = ValidationConfig(
        version=1,
        fields={"flag": FieldRuleConfig(type="boolean")},
    )
    engine = DataQualityEngine(config)

    for true_val in (True, "true", "TRUE", "1", "yes", 1):
        res = engine.validate_record({"flag": true_val})
        assert res.is_valid is True
        assert res.standardized_data["flag"] is True

    for false_val in (False, "false", "FALSE", "0", "no", 0):
        res = engine.validate_record({"flag": false_val})
        assert res.is_valid is True
        assert res.standardized_data["flag"] is False


def test_engine_datetime_parsing() -> None:
    """ISO-8601 datetime format is properly validated and normalised."""
    config = ValidationConfig(
        version=1,
        fields={"ts": FieldRuleConfig(type="datetime")},
    )
    engine = DataQualityEngine(config)

    valid_dt = "2026-11-15T08:30:00+00:00"
    res_valid = engine.validate_record({"ts": valid_dt})
    assert res_valid.is_valid is True
    assert "2026-11-15" in res_valid.standardized_data["ts"]

    res_invalid = engine.validate_record({"ts": "not-a-datetime"})
    assert res_invalid.is_valid is False
    assert res_invalid.errors[0].error_code == "TYPE_MISMATCH"


def test_silver_unique_constraints_enforced(db_session: Session) -> None:
    """Silver table rejects duplicate bronze_record_id and (batch_id, record_index)."""
    from app.models.silver_record import SilverRecord

    source = _create_source(db_session, "Constrained Source", "csv")
    batch, bronze_records = _create_succeeded_batch(
        db_session, source.id, [{"k": 1}, {"k": 2}]
    )

    run = DataQualityRun(
        batch_id=batch.id,
        status="succeeded",
        records_examined=2,
        records_valid=2,
        records_rejected=0,
        started_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),
    )
    db_session.add(run)
    db_session.commit()

    sr1 = SilverRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=0,
        standardized_data={"k": 1},
    )
    db_session.add(sr1)
    db_session.commit()

    # Duplicate bronze_record_id
    sr_dup_bronze = SilverRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=1,
        standardized_data={"k": 1},
    )
    db_session.add(sr_dup_bronze)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_rejected_unique_constraints_enforced(db_session: Session) -> None:
    """Rejected table rejects duplicate bronze_record_id."""
    from app.models.rejected_record import RejectedRecord

    source = _create_source(db_session, "Rejected Unique Source", "csv")
    batch, bronze_records = _create_succeeded_batch(
        db_session, source.id, [{"k": "bad"}]
    )

    run = DataQualityRun(
        batch_id=batch.id,
        status="succeeded",
        records_examined=1,
        records_valid=0,
        records_rejected=1,
        started_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),
    )
    db_session.add(run)
    db_session.commit()

    rr1 = RejectedRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=0,
        rejection_reasons=[{"field": "k", "error_code": "ERR"}],
    )
    db_session.add(rr1)
    db_session.commit()

    # Duplicate bronze_record_id
    rr_dup = RejectedRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=1,
        rejection_reasons=[{"field": "k", "error_code": "ERR2"}],
    )
    db_session.add(rr_dup)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_restrictive_deletion_prevents_erasing_batch_with_runs(
    db_session: Session,
) -> None:
    """ON DELETE RESTRICT prevents deleting IngestionBatch with quality runs."""
    source = _create_source(db_session, "Cascade Protection Source", "csv")
    batch, _ = _create_succeeded_batch(db_session, source.id, [])

    run = DataQualityRun(
        batch_id=batch.id,
        status="succeeded",
        records_examined=0,
        records_valid=0,
        records_rejected=0,
        started_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),
    )
    db_session.add(run)
    db_session.commit()

    db_session.delete(batch)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_pagination_on_silver_and_rejected_records(
    client: TestClient, db_session: Session
) -> None:
    """Pagination query parameters limit and skip operate deterministically."""
    source = _create_source(
        db_session,
        "Pagination Source",
        "csv",
        validation_config={
            "version": 1,
            "fields": {"num": {"type": "integer", "min": 0}},
        },
    )
    # 4 valid records, 3 invalid records
    records = [
        {"num": 10},
        {"num": -1},
        {"num": 20},
        {"num": -2},
        {"num": 30},
        {"num": -3},
        {"num": 40},
    ]
    batch, _ = _create_succeeded_batch(db_session, source.id, records)

    # Process batch
    client.post(f"/api/v1/batches/{batch.batch_id}/process")

    # Query Silver with limit=2, skip=1
    res_silver = client.get(
        f"/api/v1/batches/{batch.batch_id}/silver-records?limit=2&skip=1"
    )
    assert res_silver.status_code == 200
    silver_data = res_silver.json()
    assert len(silver_data) == 2
    assert silver_data[0]["record_index"] == 2
    assert silver_data[1]["record_index"] == 4

    # Query Rejected with limit=1, skip=2
    res_rej = client.get(
        f"/api/v1/batches/{batch.batch_id}/rejected-records?limit=1&skip=2"
    )
    assert res_rej.status_code == 200
    rej_data = res_rej.json()
    assert len(rej_data) == 1
    assert rej_data[0]["record_index"] == 5


# ============================================================================
# 5. Alembic Upgrade & Downgrade Cycle Test for Milestone 6
# ============================================================================


def test_alembic_upgrade_and_downgrade_milestone6(
    tmp_path: pytest.TempPathFactory,
) -> None:
    """Alembic executes full upgrade to head and downgrade cycle for Milestone 6."""
    from pathlib import Path

    from alembic.config import Config
    from sqlalchemy import create_engine, inspect

    from alembic import command

    db_path = Path(tmp_path) / "test_m6_migration.db"
    url = f"sqlite:///{db_path}"

    alembic_cfg = Config("alembic.ini")
    alembic_cfg.set_main_option("sqlalchemy.url", url)

    # 1. Upgrade to head
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(url)
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    assert "data_sources" in tables
    assert "ingestion_batches" in tables
    assert "bronze_records" in tables
    assert "data_quality_runs" in tables
    assert "silver_records" in tables
    assert "rejected_records" in tables

    # Verify column validation_config in data_sources
    ds_cols = {col["name"] for col in inspector.get_columns("data_sources")}
    assert "validation_config" in ds_cols

    # 2. Downgrade to 1cb7412fca9d (Milestone 5 head)
    command.downgrade(alembic_cfg, "1cb7412fca9d")
    inspector = inspect(engine)
    tables_after_m6_down = set(inspector.get_table_names())
    assert "data_sources" in tables_after_m6_down
    assert "ingestion_batches" in tables_after_m6_down
    assert "bronze_records" in tables_after_m6_down
    assert "data_quality_runs" not in tables_after_m6_down
    assert "silver_records" not in tables_after_m6_down
    assert "rejected_records" not in tables_after_m6_down

    engine.dispose()


# ============================================================================
# 6. Concurrency, Cross-Table Exclusivity & Retry Isolation Tests
# ============================================================================


def test_concurrent_active_run_rejected_with_409(
    client: TestClient, db_session: Session
) -> None:
    """Simultaneous or active quality run prevents starting another run (HTTP 409)."""
    source = _create_source(db_session, "Active Run Source")
    batch, _ = _create_succeeded_batch(db_session, source.id, [{"x": 1}])

    # Directly create an active 'running' run
    active_run = DataQualityRun(
        batch_id=batch.id,
        status="running",
        records_examined=0,
        records_valid=0,
        records_rejected=0,
        started_at=datetime.now(UTC),
        completed_at=None,
        error_message=None,
        summary={},
    )
    db_session.add(active_run)
    db_session.commit()

    # Attempt to process batch while run is active
    response = client.post(f"/api/v1/batches/{batch.batch_id}/process")
    assert response.status_code == 409
    assert "currently being processed" in response.json()["detail"].lower()


def test_database_partial_unique_index_active_run(db_session: Session) -> None:
    """Database-level partial unique index prevents two active runs for same batch."""
    source = _create_source(db_session, "Index Active Source")
    batch, _ = _create_succeeded_batch(db_session, source.id, [{"x": 1}])

    run1 = DataQualityRun(
        batch_id=batch.id,
        status="running",
        records_examined=0,
        records_valid=0,
        records_rejected=0,
        started_at=datetime.now(UTC),
        completed_at=None,
        error_message=None,
        summary={},
    )
    db_session.add(run1)
    db_session.commit()

    run2 = DataQualityRun(
        batch_id=batch.id,
        status="running",
        records_examined=0,
        records_valid=0,
        records_rejected=0,
        started_at=datetime.now(UTC),
        completed_at=None,
        error_message=None,
        summary={},
    )
    db_session.add(run2)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_database_partial_unique_index_succeeded_run(
    db_session: Session,
) -> None:
    """Database partial unique index prevents two succeeded runs for same batch."""
    source = _create_source(db_session, "Index Succeeded Source")
    batch, _ = _create_succeeded_batch(db_session, source.id, [{"x": 1}])
    now = datetime.now(UTC)

    run1 = DataQualityRun(
        batch_id=batch.id,
        status="succeeded",
        records_examined=1,
        records_valid=1,
        records_rejected=0,
        started_at=now,
        completed_at=now,
        error_message=None,
        summary={},
    )
    db_session.add(run1)
    db_session.commit()

    run2 = DataQualityRun(
        batch_id=batch.id,
        status="succeeded",
        records_examined=1,
        records_valid=1,
        records_rejected=0,
        started_at=now,
        completed_at=now,
        error_message=None,
        summary={},
    )
    db_session.add(run2)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_multiple_failed_runs_allowed(db_session: Session) -> None:
    """Multiple failed runs for the same batch are permitted for retry history."""
    source = _create_source(db_session, "Multi Failed Source")
    batch, _ = _create_succeeded_batch(db_session, source.id, [{"x": 1}])
    now = datetime.now(UTC)

    for i in range(3):
        failed_run = DataQualityRun(
            batch_id=batch.id,
            status="failed",
            records_examined=0,
            records_valid=0,
            records_rejected=0,
            started_at=now,
            completed_at=now,
            error_message=f"Error {i}",
            summary={},
        )
        db_session.add(failed_run)
        db_session.commit()

    runs = (
        db_session.query(DataQualityRun)
        .filter(DataQualityRun.batch_id == batch.id)
        .all()
    )
    assert len(runs) == 3


def test_silver_and_rejected_mutual_exclusivity_repository(
    db_session: Session,
) -> None:
    """Repository prevents inserting bronze_record_id existing in other table."""
    source = _create_source(db_session, "Exclusivity Repo Source")
    batch, bronze_records = _create_succeeded_batch(
        db_session, source.id, [{"a": 1}, {"b": 2}]
    )
    repo = QualityRepository(db_session)
    now = datetime.now(UTC)

    run = DataQualityRun(
        batch_id=batch.id,
        status="running",
        records_examined=0,
        records_valid=0,
        records_rejected=0,
        started_at=now,
        completed_at=None,
        error_message=None,
        summary={},
    )
    repo.create_run(run)
    db_session.commit()

    # Add bronze record 0 to Silver
    silver = SilverRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=0,
        standardized_data={"a": 1},
    )
    repo.bulk_create_silver_records([silver])
    db_session.commit()

    # Attempt to add same bronze record 0 to Rejected -> IntegrityError
    dup_rejected = RejectedRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=0,
        rejection_reasons=[{"code": "ERR", "message": "Failed"}],
    )
    with pytest.raises(IntegrityError):
        repo.bulk_create_rejected_records([dup_rejected])
    db_session.rollback()


def test_silver_and_rejected_mutual_exclusivity_trigger(
    db_session: Session,
) -> None:
    """Database trigger prevents inserting same bronze_record_id into both tables."""
    source = _create_source(db_session, "Exclusivity Trigger Source")
    batch, bronze_records = _create_succeeded_batch(db_session, source.id, [{"x": 100}])
    now = datetime.now(UTC)

    run = DataQualityRun(
        batch_id=batch.id,
        status="running",
        records_examined=0,
        records_valid=0,
        records_rejected=0,
        started_at=now,
        completed_at=None,
        error_message=None,
        summary={},
    )
    db_session.add(run)
    db_session.commit()

    silver = SilverRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=0,
        standardized_data={"x": 100},
    )
    db_session.add(silver)
    db_session.commit()

    rejected = RejectedRecord(
        run_id=run.id,
        batch_id=batch.id,
        bronze_record_id=bronze_records[0].id,
        record_index=0,
        rejection_reasons=[{"code": "FAIL"}],
    )
    db_session.add(rejected)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_failed_run_retry_isolation(db_session: Session) -> None:
    """Retrying a failed run deletes only records belonging to the failed run."""
    source = _create_source(
        db_session,
        "Retry Isolation Source",
        validation_config={
            "version": 1,
            "fields": {"val": {"type": "integer", "min": 0}},
        },
    )
    batch1, _ = _create_succeeded_batch(
        db_session, source.id, [{"val": 10}, {"val": 20}]
    )
    batch2, _ = _create_succeeded_batch(
        db_session, source.id, [{"val": 30}, {"val": -5}]
    )

    service = DataQualityService(db_session)

    # Process Batch 1 -> Succeeded run with 2 silver records
    run1 = service.process_batch(batch1.batch_id)
    assert run1.status == "succeeded"
    assert run1.records_valid == 2

    # Verify Batch 1 has 2 silver records
    _, s1_records = service.list_silver_records(batch1.batch_id)
    assert len(s1_records) == 2

    # Create a failed run on Batch 2 with an orphaned silver record
    now = datetime.now(UTC)
    failed_run = DataQualityRun(
        batch_id=batch2.id,
        status="failed",
        records_examined=1,
        records_valid=1,
        records_rejected=0,
        started_at=now,
        completed_at=now,
        error_message="Simulated run failure",
        summary={},
    )
    db_session.add(failed_run)
    db_session.commit()

    b2_records = BatchRepository(db_session).list_records_for_batch(batch2.id)
    orphan_silver = SilverRecord(
        run_id=failed_run.id,
        batch_id=batch2.id,
        bronze_record_id=b2_records[0].id,
        record_index=0,
        standardized_data={"val": 30},
    )
    db_session.add(orphan_silver)
    db_session.commit()

    # Retry Batch 2
    retry_run = service.process_batch(batch2.batch_id)
    assert retry_run.status == "succeeded"
    assert retry_run.records_valid == 1
    assert retry_run.records_rejected == 1

    # Verify Batch 1 records were completely untouched
    _, s1_after = service.list_silver_records(batch1.batch_id)
    assert len(s1_after) == 2


def test_list_quality_runs_rejected_and_batch_lineage_endpoints(
    client: TestClient,
) -> None:
    """Verify /quality-runs, /rejected-records, and /batches/{id}/lineage APIs."""
    # Unauthenticated access must be rejected with HTTP 401
    assert client.get("/api/v1/quality-runs").status_code == 401
    assert client.get("/api/v1/rejected-records").status_code == 401

    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "lineage_tester@datapulse.io",
            "password": "LineagePassword123!",
            "full_name": "Lineage Tester",
            "role": "analyst",
        },
    )
    assert reg_resp.status_code == 201
    headers = {"Authorization": f"Bearer {reg_resp.json()['access_token']}"}

    src_resp = client.post(
        "/api/v1/sources",
        json={
            "name": "Lineage Test Source",
            "source_type": "csv",
            "validation_config": {
                "version": 1,
                "fields": {
                    "sku": {"type": "string", "required": True},
                    "quantity": {"type": "integer", "required": True, "min": 1},
                    "unit_price": {"type": "number", "required": True, "min": 0.01},
                    "warehouse": {"type": "string", "required": True},
                },
            },
        },
    )
    assert src_resp.status_code == 201
    source_id = src_resp.json()["id"]

    csv_data = (
        "sku,quantity,unit_price,warehouse\n"
        "LIN-1,10,15.0,WH-A\n"
        "LIN-BAD,-2,15.0,WH-A\n"
    )
    ingest_resp = client.post(
        f"/api/v1/sources/{source_id}/ingest/csv",
        files={"file": ("lin.csv", csv_data.encode(), "text/csv")},
        data={"delimiter": ","},
    )
    assert ingest_resp.status_code == 200
    batch_id = ingest_resp.json()["batch_id"]

    # Unauthenticated lineage access must be rejected
    assert client.get(f"/api/v1/batches/{batch_id}/lineage").status_code == 401

    # Process quality and Gold
    q_resp = client.post(f"/api/v1/batches/{batch_id}/process")
    assert q_resp.status_code == 200
    run_id = q_resp.json()["run_id"]

    gold_resp = client.post(f"/api/v1/sources/{source_id}/gold/process")
    assert gold_resp.status_code == 200

    # 1. List quality runs filtered by batch_id
    runs_resp = client.get(
        f"/api/v1/quality-runs?batch_id={batch_id}", headers=headers
    )
    assert runs_resp.status_code == 200
    runs = runs_resp.json()
    assert len(runs) == 1
    assert runs[0]["run_id"] == run_id
    assert runs[0]["records_examined"] == 2

    # 2. List rejected records across batches
    rej_resp = client.get(
        f"/api/v1/rejected-records?batch_id={batch_id}", headers=headers
    )
    assert rej_resp.status_code == 200
    rej_items = rej_resp.json()
    assert len(rej_items) == 1
    assert rej_items[0]["batch_id"] == batch_id

    # 3. Persisted batch lineage including Gold promotion
    lin_resp = client.get(
        f"/api/v1/batches/{batch_id}/lineage", headers=headers
    )
    assert lin_resp.status_code == 200
    lin = lin_resp.json()
    assert lin["total_records"] == 2
    assert lin["quality_run"]["run_id"] == run_id
    assert lin["source"]["id"] == source_id
    assert lin["records"][0]["outcome"] == "promoted"
    assert lin["records"][0]["promoted_to_gold"] is True
    assert lin["records"][0]["gold_inventory_item_id"] is not None
    assert lin["records"][1]["outcome"] == "quarantined"
    assert lin["records"][1]["promoted_to_gold"] is False
    assert len(lin["records"][1]["rejection_reasons"]) == 1
