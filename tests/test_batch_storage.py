"""Tests for Milestone 5: Bronze Raw-Data Storage and Ingestion Batch Management."""

import io
import uuid
from datetime import UTC, datetime
from unittest.mock import MagicMock, patch

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.bronze_record import BronzeRecord
from app.models.data_source import DataSource
from app.models.ingestion_batch import IngestionBatch
from app.repositories.batch import BatchRepository
from app.services.ingestion import IngestionService


def _create_source(
    db: Session,
    name: str = "Test Source",
    source_type: str = "csv",
    is_active: bool = True,
) -> DataSource:
    """Helper to create and persist a test DataSource."""
    source = DataSource(name=name, source_type=source_type, is_active=is_active)
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


def _mock_httpx_stream(
    status_code: int = 200,
    content: bytes = b"",
    is_error: bool = False,
) -> MagicMock:
    """Helper to create a mock httpx streaming response."""
    response = MagicMock(spec=httpx.Response)
    response.status_code = status_code
    response.is_redirect = False
    response.is_error = is_error or (status_code >= 400)
    response.iter_bytes.return_value = [content]

    mock_stream = MagicMock()
    mock_stream.__enter__.return_value = response
    return mock_stream


# ============================================================================
# 1. Database Model Constraints & Lifecycle State Invariants
# ============================================================================


def test_batch_model_running_state_valid(db_session: Session) -> None:
    """Valid 'running' batch satisfies all lifecycle invariants."""
    source = _create_source(db_session, "Batch Source", "csv")
    batch = IngestionBatch(
        source_id=source.id,
        status="running",
        records_received=0,
        records_stored=0,
        bytes_received=0,
        started_at=datetime.now(UTC),
        completed_at=None,
        error_message=None,
        batch_metadata={"test": "init"},
    )
    db_session.add(batch)
    db_session.commit()
    db_session.refresh(batch)

    assert batch.id is not None
    assert isinstance(batch.batch_id, uuid.UUID)
    assert batch.status == "running"
    assert batch.records_stored == 0
    assert batch.completed_at is None
    assert batch.error_message is None


def test_batch_model_succeeded_state_valid(db_session: Session) -> None:
    """Valid 'succeeded' batch requires completed_at, no error, and matched counts."""
    source = _create_source(db_session, "Batch Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="succeeded",
        records_received=5,
        records_stored=5,
        bytes_received=1024,
        started_at=now,
        completed_at=now,
        error_message=None,
        batch_metadata={"rows": 5},
    )
    db_session.add(batch)
    db_session.commit()
    db_session.refresh(batch)

    assert batch.status == "succeeded"
    assert batch.records_received == batch.records_stored == 5
    assert batch.completed_at is not None
    assert batch.error_message is None


def test_batch_model_failed_state_valid(db_session: Session) -> None:
    """Valid 'failed' batch requires completed_at, error, and records_stored=0."""
    source = _create_source(db_session, "Batch Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="failed",
        records_received=10,  # Extraction succeeded but persistence failed
        records_stored=0,
        bytes_received=2048,
        started_at=now,
        completed_at=now,
        error_message="Simulated database constraint violation",
        batch_metadata={},
    )
    db_session.add(batch)
    db_session.commit()
    db_session.refresh(batch)

    assert batch.status == "failed"
    assert batch.records_received == 10
    assert batch.records_stored == 0
    assert batch.error_message is not None


def test_batch_lifecycle_constraint_rejects_running_with_completed_at(
    db_session: Session,
) -> None:
    """Lifecycle constraint rejects 'running' batch with non-null completed_at."""
    source = _create_source(db_session, "Batch Source", "csv")
    batch = IngestionBatch(
        source_id=source.id,
        status="running",
        records_received=0,
        records_stored=0,
        bytes_received=0,
        started_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),  # Invalid for running
        error_message=None,
    )
    db_session.add(batch)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_batch_lifecycle_constraint_rejects_running_with_records_stored(
    db_session: Session,
) -> None:
    """Lifecycle constraint rejects 'running' batch with records_stored > 0."""
    source = _create_source(db_session, "Batch Source", "csv")
    batch = IngestionBatch(
        source_id=source.id,
        status="running",
        records_received=0,
        records_stored=5,  # Invalid for running
        bytes_received=0,
        started_at=datetime.now(UTC),
        completed_at=None,
        error_message=None,
    )
    db_session.add(batch)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_batch_lifecycle_constraint_rejects_succeeded_count_mismatch(
    db_session: Session,
) -> None:
    """Lifecycle constraint rejects succeeded when received != stored."""
    source = _create_source(db_session, "Batch Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="succeeded",
        records_received=10,
        records_stored=5,  # Mismatch!
        bytes_received=100,
        started_at=now,
        completed_at=now,
        error_message=None,
    )
    db_session.add(batch)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_batch_lifecycle_constraint_rejects_failed_with_stored_records(
    db_session: Session,
) -> None:
    """Lifecycle constraint rejects 'failed' batch where records_stored > 0."""
    source = _create_source(db_session, "Batch Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="failed",
        records_received=5,
        records_stored=5,  # Invalid for failed!
        bytes_received=100,
        started_at=now,
        completed_at=now,
        error_message="Error occurred",
    )
    db_session.add(batch)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_batch_counts_non_negative_constraints(db_session: Session) -> None:
    """Check constraints reject negative counters."""
    source = _create_source(db_session, "Batch Source", "csv")
    batch = IngestionBatch(
        source_id=source.id,
        status="running",
        records_received=-1,  # Invalid
        records_stored=0,
        bytes_received=0,
        started_at=datetime.now(UTC),
    )
    db_session.add(batch)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


# ============================================================================
# 2. Bronze Record Model & Referential Integrity
# ============================================================================


def test_bronze_record_sequential_indexing_and_uniqueness(db_session: Session) -> None:
    """BronzeRecord enforces zero-based indexing and (batch_id, record_index) unique."""
    source = _create_source(db_session, "Bronze Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="succeeded",
        records_received=2,
        records_stored=2,
        bytes_received=50,
        started_at=now,
        completed_at=now,
    )
    db_session.add(batch)
    db_session.commit()

    rec0 = BronzeRecord(batch_id=batch.id, record_index=0, raw_data={"col": "A"})
    rec1 = BronzeRecord(batch_id=batch.id, record_index=1, raw_data={"col": "B"})
    db_session.add_all([rec0, rec1])
    db_session.commit()

    assert rec0.id is not None
    assert rec1.id is not None
    assert rec0.record_index == 0
    assert rec1.record_index == 1

    # Attempting duplicate record_index for same batch raises IntegrityError
    dup_rec = BronzeRecord(batch_id=batch.id, record_index=0, raw_data={"col": "DUP"})
    db_session.add(dup_rec)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_bronze_record_negative_index_rejected(db_session: Session) -> None:
    """Check constraint rejects negative record_index."""
    source = _create_source(db_session, "Bronze Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="running",
        started_at=now,
    )
    db_session.add(batch)
    db_session.commit()

    invalid_rec = BronzeRecord(
        batch_id=batch.id, record_index=-1, raw_data={"bad": "idx"}
    )
    db_session.add(invalid_rec)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_restrictive_deletion_prevents_erasing_source_with_batches(
    db_session: Session,
) -> None:
    """ON DELETE RESTRICT prevents deleting DataSource with batches."""
    source = _create_source(db_session, "Protected Source", "csv")
    batch = IngestionBatch(
        source_id=source.id,
        status="running",
        started_at=datetime.now(UTC),
    )
    db_session.add(batch)
    db_session.commit()

    # Attempt to delete the DataSource
    db_session.delete(source)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


# ============================================================================
# 3. Ingestion Pipeline & Bronze Storage Integration Tests
# ============================================================================


def test_csv_ingestion_persists_batch_and_bronze_records(
    client: TestClient, db_session: Session
) -> None:
    """CSV ingestion successfully creates batch and persists all Bronze records."""
    source = _create_source(db_session, "Suppliers CSV", "csv")
    csv_bytes = (
        b"sku,item,price\n"
        b"SKU-001,Wireless Mouse,29.99\n"
        b"SKU-002,Mechanical Keyboard,89.50\n"
    )

    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("inventory.csv", io.BytesIO(csv_bytes), "text/csv")},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["source_id"] == source.id
    assert data["records_count"] == 2
    assert data["records_stored"] == 2
    assert data["bytes_received"] == len(csv_bytes)
    assert "batch_id" in data
    batch_uuid = uuid.UUID(data["batch_id"])

    # Verify batch in DB
    batch_repo = BatchRepository(db_session)
    batch = batch_repo.get_batch_by_uuid(batch_uuid)
    assert batch is not None
    assert batch.status == "succeeded"
    assert batch.records_received == 2
    assert batch.records_stored == 2
    assert batch.completed_at is not None
    assert batch.error_message is None

    # Verify Bronze records in DB
    records = batch_repo.list_records_for_batch(batch.id)
    assert len(records) == 2
    assert records[0].record_index == 0
    assert records[0].raw_data == {
        "sku": "SKU-001",
        "item": "Wireless Mouse",
        "price": "29.99",
    }
    assert records[1].record_index == 1
    assert records[1].raw_data == {
        "sku": "SKU-002",
        "item": "Mechanical Keyboard",
        "price": "89.50",
    }


def test_rest_ingestion_persists_batch_and_bronze_records(
    client: TestClient, db_session: Session
) -> None:
    """REST ingestion creates batch and persists JSON records into Bronze."""
    source = _create_source(db_session, "Orders API", "rest")
    payload = {
        "data": [
            {"order_id": "ORD-1", "amount": 150.0},
            {"order_id": "ORD-2", "amount": 220.5},
        ]
    }
    mock_stream = _mock_httpx_stream(
        status_code=200,
        content=str(payload).replace("'", '"').encode(),
    )

    with (
        patch(
            "socket.getaddrinfo",
            return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
        ),
        patch.object(httpx.Client, "stream", return_value=mock_stream),
    ):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={"endpoint_url": "https://api.example.com/orders"},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["records_count"] == 2
    assert data["records_stored"] == 2
    batch_uuid = uuid.UUID(data["batch_id"])

    # Verify batch and Bronze records
    batch_repo = BatchRepository(db_session)
    batch = batch_repo.get_batch_by_uuid(batch_uuid)
    assert batch is not None
    assert batch.status == "succeeded"
    records = batch_repo.list_records_for_batch(batch.id)
    assert len(records) == 2
    assert records[0].raw_data["order_id"] == "ORD-1"
    assert records[1].raw_data["order_id"] == "ORD-2"


def test_empty_valid_ingestion_creates_succeeded_batch(
    client: TestClient, db_session: Session
) -> None:
    """Empty CSV with valid header creates a succeeded batch with 0 records."""
    source = _create_source(db_session, "Empty CSV", "csv")
    csv_bytes = b"col1,col2\n"

    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("empty.csv", io.BytesIO(csv_bytes), "text/csv")},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["records_count"] == 0
    assert data["records_stored"] == 0

    batch_repo = BatchRepository(db_session)
    batch = batch_repo.get_batch_by_uuid(uuid.UUID(data["batch_id"]))
    assert batch is not None
    assert batch.status == "succeeded"
    assert batch.records_received == 0
    assert batch.records_stored == 0
    records = batch_repo.list_records_for_batch(batch.id)
    assert len(records) == 0


def test_adapter_failure_records_failed_batch_and_zero_bronze_records(
    client: TestClient, db_session: Session
) -> None:
    """Adapter failure marks batch as failed with 0 Bronze records."""
    source = _create_source(db_session, "Syntax Error Source", "csv")
    # CSV with field exceeding size limit triggers 422
    huge_field = "A" * (128 * 1024 + 1)
    bad_csv = f"h1,h2\nval1,{huge_field}\n".encode()

    response = client.post(
        f"/api/v1/sources/{source.id}/ingest/csv",
        files={"file": ("overflow.csv", io.BytesIO(bad_csv), "text/csv")},
    )

    assert response.status_code == 422

    # Verify a failed batch exists in the database
    batch_repo = BatchRepository(db_session)
    batches = batch_repo.list_batches(source_id=source.id)
    assert len(batches) == 1
    failed_batch = batches[0]
    assert failed_batch.status == "failed"
    assert failed_batch.records_stored == 0
    assert failed_batch.error_message is not None
    assert (
        "field_size_limit" in failed_batch.error_message
        or "failed" in failed_batch.error_message
    )

    # Verify 0 Bronze records were persisted
    records = batch_repo.list_records_for_batch(failed_batch.id)
    assert len(records) == 0


def test_rest_timeout_records_failed_batch(
    client: TestClient, db_session: Session
) -> None:
    """REST upstream timeout records a failed batch with sanitized diagnostics."""
    source = _create_source(db_session, "Timeout REST Source", "rest")

    with (
        patch(
            "socket.getaddrinfo",
            return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
        ),
        patch.object(
            httpx.Client,
            "stream",
            side_effect=httpx.TimeoutException("Upstream connection timed out"),
        ),
    ):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={"endpoint_url": "https://api.example.com/slow"},
        )

    assert response.status_code == 504

    batch_repo = BatchRepository(db_session)
    batches = batch_repo.list_batches(source_id=source.id)
    assert len(batches) == 1
    failed_batch = batches[0]
    assert failed_batch.status == "failed"
    assert failed_batch.records_stored == 0
    assert "timed out" in failed_batch.error_message.lower()


def test_rollback_on_persistence_failure_leaves_zero_bronze_records(
    db_session: Session,
) -> None:
    """Simulated DB failure during Bronze insert triggers rollback and marks failed."""
    source = _create_source(db_session, "Rollback Source", "csv")
    service = IngestionService(db_session)

    # Mock bulk_create_records to raise an IntegrityError
    with patch.object(
        BatchRepository,
        "bulk_create_records",
        side_effect=IntegrityError(
            "Simulated DB failure", params=None, orig=Exception("disk full")
        ),
    ):
        csv_file = io.BytesIO(b"a,b\n1,2\n3,4\n")
        upload_file = MagicMock()
        upload_file.file = csv_file
        upload_file.filename = "test.csv"

        with pytest.raises(HTTPException) as exc_info:
            service.ingest_csv(source.id, upload_file)
        assert exc_info.value.status_code == 500

    batch_repo = BatchRepository(db_session)
    batches = batch_repo.list_batches(source_id=source.id)
    assert len(batches) == 1
    failed_batch = batches[0]
    assert failed_batch.status == "failed"
    assert failed_batch.records_stored == 0
    # Extraction succeeded before insert failed
    assert failed_batch.records_received == 2
    assert failed_batch.bytes_received == len(b"a,b\n1,2\n3,4\n")

    # Assert 0 Bronze records were left behind
    records = batch_repo.list_records_for_batch(failed_batch.id)
    assert len(records) == 0


def test_post_commit_exception_preserves_succeeded_batch_and_records(
    db_session: Session,
) -> None:
    """Post-commit errors outside transaction boundary cannot invalidate batch."""
    source = _create_source(db_session, "Post Commit Source", "csv")
    service = IngestionService(db_session)

    csv_bytes = b"sku,qty\nA-1,10\nA-2,20\n"
    upload_file = MagicMock()
    upload_file.file = io.BytesIO(csv_bytes)
    upload_file.filename = "items.csv"

    # Patch IngestionResult in app.services.ingestion to raise after commit
    with patch(
        "app.services.ingestion.IngestionResult",
        side_effect=RuntimeError("Post-commit serialization failure"),
    ):
        with pytest.raises(RuntimeError, match="Post-commit serialization failure"):
            service.ingest_csv(source.id, upload_file)

    # Verify that the committed batch remains 'succeeded' and Bronze records intact
    batch_repo = BatchRepository(db_session)
    batches = batch_repo.list_batches(source_id=source.id)
    assert len(batches) == 1
    batch = batches[0]
    assert batch.status == "succeeded"
    assert batch.records_received == 2
    assert batch.records_stored == 2
    assert batch.bytes_received == len(csv_bytes)
    assert batch.error_message is None

    records = batch_repo.list_records_for_batch(batch.id)
    assert len(records) == 2
    assert records[0].raw_data == {"sku": "A-1", "qty": "10"}
    assert records[1].raw_data == {"sku": "A-2", "qty": "20"}


def test_extraction_failure_records_zero_counts(
    db_session: Session,
) -> None:
    """Extraction failure before response records 0 records and 0 bytes."""
    source = _create_source(db_session, "Extract Fail Source", "csv")
    service = IngestionService(db_session)

    bad_stream = MagicMock()
    bad_stream.tell.return_value = 50
    bad_stream.seek.side_effect = OSError("ESPIPE")
    upload_file = MagicMock()
    upload_file.file = bad_stream
    upload_file.filename = "unseekable.csv"

    with pytest.raises(HTTPException) as exc_info:
        service.ingest_csv(source.id, upload_file)
    assert exc_info.value.status_code == 422

    batch_repo = BatchRepository(db_session)
    batches = batch_repo.list_batches(source_id=source.id)
    assert len(batches) == 1
    batch = batches[0]
    assert batch.status == "failed"
    assert batch.records_received == 0
    assert batch.records_stored == 0
    assert batch.bytes_received == 0
    assert batch.error_message is not None


def test_nested_metadata_recursive_redaction_persisted(
    client: TestClient, db_session: Session
) -> None:
    """Nested secrets in REST request parameters are sanitized in batch_metadata."""
    source = _create_source(db_session, "Auth REST Source", "rest")
    payload = {"data": [{"user": "alice"}]}
    mock_stream = _mock_httpx_stream(
        status_code=200,
        content=str(payload).replace("'", '"').encode(),
    )

    with (
        patch(
            "socket.getaddrinfo",
            return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
        ),
        patch.object(httpx.Client, "stream", return_value=mock_stream),
    ):
        response = client.post(
            f"/api/v1/sources/{source.id}/ingest/rest",
            json={
                "endpoint_url": "https://api.example.com/data",
                "headers": {"Authorization": "Bearer super-secret-token"},
                "params": {"filters": {"api_key": "top-secret-key"}},
            },
        )

    assert response.status_code == 200
    batch_uuid = uuid.UUID(response.json()["batch_id"])

    batch_repo = BatchRepository(db_session)
    batch = batch_repo.get_batch_by_uuid(batch_uuid)
    assert batch is not None
    # Verify redacted metadata
    meta = batch.batch_metadata
    assert meta["headers"]["Authorization"] == "***REDACTED***"
    assert meta["params"]["filters"]["api_key"] == "***REDACTED***"


# ============================================================================
# 4. Batch Inspection API Endpoints
# ============================================================================


def test_list_batches_filtering_and_pagination(
    client: TestClient, db_session: Session
) -> None:
    """GET /api/v1/batches supports pagination and filtering by source_id and status."""
    source1 = _create_source(db_session, "Source One", "csv")
    source2 = _create_source(db_session, "Source Two", "csv")

    now = datetime.now(UTC)
    b1 = IngestionBatch(
        source_id=source1.id,
        status="succeeded",
        records_received=10,
        records_stored=10,
        bytes_received=100,
        started_at=now,
        completed_at=now,
    )
    b2 = IngestionBatch(
        source_id=source1.id,
        status="failed",
        records_received=0,
        records_stored=0,
        bytes_received=0,
        started_at=now,
        completed_at=now,
        error_message="Error",
    )
    b3 = IngestionBatch(
        source_id=source2.id,
        status="succeeded",
        records_received=20,
        records_stored=20,
        bytes_received=200,
        started_at=now,
        completed_at=now,
    )
    db_session.add_all([b1, b2, b3])
    db_session.commit()

    # List all
    res = client.get("/api/v1/batches")
    assert res.status_code == 200
    assert len(res.json()) >= 3

    # Filter by source_id
    res_s1 = client.get(f"/api/v1/batches?source_id={source1.id}")
    assert res_s1.status_code == 200
    data_s1 = res_s1.json()
    assert len(data_s1) == 2
    assert all(b["source_id"] == source1.id for b in data_s1)

    # Filter by status
    res_failed = client.get("/api/v1/batches?status=failed")
    assert res_failed.status_code == 200
    assert all(b["status"] == "failed" for b in res_failed.json())

    # Pagination skip/limit
    res_page = client.get("/api/v1/batches?limit=1&skip=0")
    assert res_page.status_code == 200
    assert len(res_page.json()) == 1


def test_get_batch_by_uuid_and_404(client: TestClient, db_session: Session) -> None:
    """GET /api/v1/batches/{batch_id} returns detail or 404 for missing UUID."""
    source = _create_source(db_session, "Detail Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="succeeded",
        records_received=3,
        records_stored=3,
        bytes_received=75,
        started_at=now,
        completed_at=now,
        batch_metadata={"fmt": "csv"},
    )
    db_session.add(batch)
    db_session.commit()
    db_session.refresh(batch)

    # Valid UUID
    res = client.get(f"/api/v1/batches/{batch.batch_id}")
    assert res.status_code == 200
    data = res.json()
    assert data["batch_id"] == str(batch.batch_id)
    assert data["status"] == "succeeded"
    assert data["metadata"]["fmt"] == "csv"

    # Missing UUID
    missing_uuid = uuid.uuid4()
    res_missing = client.get(f"/api/v1/batches/{missing_uuid}")
    assert res_missing.status_code == 404
    assert f"Batch with ID '{missing_uuid}' not found." in res_missing.json()["detail"]


def test_get_batch_records_pagination_and_source_resolution(
    client: TestClient, db_session: Session
) -> None:
    """GET /batches/{id}/records returns Bronze records with resolved source_id."""
    source = _create_source(db_session, "Record API Source", "csv")
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source.id,
        status="succeeded",
        records_received=3,
        records_stored=3,
        bytes_received=90,
        started_at=now,
        completed_at=now,
    )
    db_session.add(batch)
    db_session.commit()

    records = [
        BronzeRecord(batch_id=batch.id, record_index=i, raw_data={"row": i})
        for i in range(3)
    ]
    db_session.add_all(records)
    db_session.commit()

    # Query records
    res = client.get(f"/api/v1/batches/{batch.batch_id}/records")
    assert res.status_code == 200
    data = res.json()
    assert len(data) == 3
    for i, item in enumerate(data):
        assert item["batch_id"] == str(batch.batch_id)
        assert item["source_id"] == source.id
        assert item["record_index"] == i
        assert item["raw_data"] == {"row": i}

    # Query with pagination limit=2
    res_limit = client.get(f"/api/v1/batches/{batch.batch_id}/records?limit=2&skip=1")
    assert res_limit.status_code == 200
    assert len(res_limit.json()) == 2
    assert res_limit.json()[0]["record_index"] == 1

    # Missing batch returns 404
    res_404 = client.get(f"/api/v1/batches/{uuid.uuid4()}/records")
    assert res_404.status_code == 404


def test_alembic_upgrade_and_downgrade_milestone5(
    tmp_path: pytest.TempPathFactory,
) -> None:
    """Alembic executes full upgrade to head and downgrade cycle on isolated DB."""
    from pathlib import Path

    from alembic.config import Config
    from sqlalchemy import create_engine, inspect

    from alembic import command

    db_path = Path(tmp_path) / "test_m5_migration.db"
    url = f"sqlite:///{db_path}"

    alembic_cfg = Config("alembic.ini")
    alembic_cfg.set_main_option("sqlalchemy.url", url)

    # 1. Upgrade to head (creates data_sources, ingestion_batches, bronze_records)
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(url)
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    assert "data_sources" in tables
    assert "ingestion_batches" in tables
    assert "bronze_records" in tables

    # 2. Downgrade to 5104853c9ceb (drops bronze_records and ingestion_batches)
    command.downgrade(alembic_cfg, "5104853c9ceb")
    inspector = inspect(engine)
    tables_after_m5_down = set(inspector.get_table_names())
    assert "data_sources" in tables_after_m5_down
    assert "ingestion_batches" not in tables_after_m5_down
    assert "bronze_records" not in tables_after_m5_down

    # 3. Downgrade to base (drops data_sources)
    command.downgrade(alembic_cfg, "base")
    inspector = inspect(engine)
    tables_base = set(inspector.get_table_names())
    assert "data_sources" not in tables_base

    engine.dispose()
