"""Tests for Milestone 7: Incremental Processing, Watermarks & Gold Layer."""

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import Session

from app.models.bronze_record import BronzeRecord
from app.models.data_quality_run import DataQualityRun
from app.models.data_source import DataSource
from app.models.gold_inventory_item import GoldInventoryItem
from app.models.gold_processing_run import GoldProcessingRun
from app.models.gold_sales_contribution import GoldSalesContribution
from app.models.gold_sales_summary import GoldSalesSummary
from app.models.gold_supplier_performance import GoldSupplierPerformance
from app.models.gold_watermark import GoldWatermark
from app.models.ingestion_batch import IngestionBatch
from app.models.rejected_record import RejectedRecord
from app.models.silver_record import SilverRecord
from app.services.gold_service import GoldService

# ============================================================================
# Helpers
# ============================================================================


def _create_source(
    db: Session,
    name: str = "Test Supply Source",
    source_type: str = "csv",
    is_active: bool = True,
) -> DataSource:
    source = DataSource(name=name, source_type=source_type, is_active=is_active)
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


def _create_batch_with_silver(
    db: Session,
    source_id: int,
    records_data: list[dict[str, Any]],
    rejected_count: int = 0,
) -> tuple[IngestionBatch, list[SilverRecord]]:
    now = datetime.now(UTC)
    batch = IngestionBatch(
        source_id=source_id,
        status="succeeded",
        records_received=len(records_data) + rejected_count,
        records_stored=len(records_data) + rejected_count,
        bytes_received=500,
        started_at=now,
        completed_at=now,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)

    # Create dummy quality run
    qrun = DataQualityRun(
        batch_id=batch.id,
        status="succeeded",
        records_examined=len(records_data) + rejected_count,
        records_valid=len(records_data),
        records_rejected=rejected_count,
        started_at=now,
        completed_at=now,
    )
    db.add(qrun)
    db.commit()
    db.refresh(qrun)

    # Create Bronze and Silver records
    silver_records = []
    for idx, data in enumerate(records_data):
        bronze = BronzeRecord(
            batch_id=batch.id,
            record_index=idx,
            raw_data=data,
        )
        db.add(bronze)
        db.flush()

        silver = SilverRecord(
            run_id=qrun.id,
            batch_id=batch.id,
            bronze_record_id=bronze.id,
            record_index=idx,
            standardized_data=data,
            created_at=now,
        )
        db.add(silver)
        silver_records.append(silver)

    # Optionally add rejected records for supplier pass-rate calculation
    for r_idx in range(rejected_count):
        bronze = BronzeRecord(
            batch_id=batch.id,
            record_index=len(records_data) + r_idx,
            raw_data={"corrupted": True},
        )
        db.add(bronze)
        db.flush()

        rej = RejectedRecord(
            run_id=qrun.id,
            batch_id=batch.id,
            bronze_record_id=bronze.id,
            record_index=len(records_data) + r_idx,
            rejection_reasons=[
                {"field": "sku", "error_code": "REQUIRED_FIELD_MISSING"}
            ],
        )
        db.add(rej)

    db.commit()
    for s in silver_records:
        db.refresh(s)
    return batch, silver_records


# ============================================================================
# 1. Incremental Processing Engine & Watermark Progression Tests
# ============================================================================


def test_first_time_source_incremental_processing(db_session: Session) -> None:
    """Incremental processing advances watermark on eligible Silver records."""
    source = _create_source(db_session, "Source A")
    batch, silvers = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-100",
                "warehouse": "WH-NORTH",
                "product_name": "Part A",
                "quantity": 10,
                "unit_price": 5.0,
            },
            {
                "sku": "SKU-101",
                "warehouse": "WH-SOUTH",
                "product_name": "Part B",
                "quantity": 20,
                "unit_price": 12.5,
            },
        ],
    )

    service = GoldService(db_session)
    run = service.process_source_incrementally(source.id)

    assert run.status == "succeeded"
    assert run.records_considered == 2
    assert run.records_inserted == 2
    assert run.records_updated == 0
    assert run.records_skipped == 0
    assert run.watermark_before == 0
    assert run.watermark_after == silvers[-1].id

    # Verify watermark persisted
    watermark = db_session.query(GoldWatermark).filter_by(source_id=source.id).first()
    assert watermark is not None
    assert watermark.last_processed_silver_id == silvers[-1].id
    assert watermark.records_processed_total == 2


def test_repeated_processing_is_idempotent(db_session: Session) -> None:
    """Running incremental processing again with no new records processes zero rows."""
    source = _create_source(db_session, "Source Idempotent")
    _create_batch_with_silver(
        db_session,
        source.id,
        [{"sku": "SKU-200", "warehouse": "WH-1", "quantity": 5, "unit_price": 10.0}],
    )

    service = GoldService(db_session)
    run1 = service.process_source_incrementally(source.id)
    assert run1.records_inserted == 1

    # Second run immediately after
    run2 = service.process_source_incrementally(source.id)
    assert run2.status == "succeeded"
    assert run2.records_considered == 0
    assert run2.records_inserted == 0
    assert run2.records_updated == 0
    assert run2.records_skipped == 0
    assert run2.watermark_after == run1.watermark_after


def test_empty_silver_input(db_session: Session) -> None:
    """Processing a source with zero Silver records succeeds safely."""
    source = _create_source(db_session, "Empty Source")
    service = GoldService(db_session)
    run = service.process_source_incrementally(source.id)

    assert run.status == "succeeded"
    assert run.records_considered == 0
    assert run.watermark_before == 0
    assert run.watermark_after == 0


def test_multiple_batches_advances_watermark(db_session: Session) -> None:
    """Multiple batches for the same source monotonically advance the high watermark."""
    source = _create_source(db_session, "Multi-Batch Source")
    service = GoldService(db_session)

    # Batch 1
    _, silvers1 = _create_batch_with_silver(
        db_session,
        source.id,
        [{"sku": "SKU-B1", "warehouse": "WH-A", "quantity": 50, "unit_price": 2.0}],
    )
    run1 = service.process_source_incrementally(source.id)
    assert run1.watermark_after == silvers1[-1].id

    # Batch 2
    _, silvers2 = _create_batch_with_silver(
        db_session,
        source.id,
        [{"sku": "SKU-B2", "warehouse": "WH-B", "quantity": 30, "unit_price": 4.0}],
    )
    run2 = service.process_source_incrementally(source.id)
    assert run2.records_considered == 1
    assert run2.watermark_before == silvers1[-1].id
    assert run2.watermark_after == silvers2[-1].id
    assert run2.watermark_after > run1.watermark_after


def test_multiple_sources_watermarks_are_isolated(db_session: Session) -> None:
    """Watermarks for different sources do not interfere with each other."""
    s1 = _create_source(db_session, "Source Alpha")
    s2 = _create_source(db_session, "Source Beta")

    _create_batch_with_silver(
        db_session,
        s1.id,
        [{"sku": "SKU-A1", "warehouse": "WH-A", "quantity": 10, "unit_price": 1.0}],
    )
    _create_batch_with_silver(
        db_session,
        s2.id,
        [
            {"sku": "SKU-B1", "warehouse": "WH-B", "quantity": 20, "unit_price": 2.0},
            {"sku": "SKU-B2", "warehouse": "WH-B", "quantity": 30, "unit_price": 3.0},
        ],
    )

    service = GoldService(db_session)
    run1 = service.process_source_incrementally(s1.id)
    run2 = service.process_source_incrementally(s2.id)

    assert run1.records_inserted == 1
    assert run2.records_inserted == 2

    wm1 = db_session.query(GoldWatermark).filter_by(source_id=s1.id).first()
    wm2 = db_session.query(GoldWatermark).filter_by(source_id=s2.id).first()
    assert wm1 is not None and wm2 is not None
    assert wm1.records_processed_total == 1
    assert wm2.records_processed_total == 2


# ============================================================================
# 2. Deduplication, Upsert & Late Record Tests
# ============================================================================


def test_changed_record_updates_inventory_and_lineage(db_session: Session) -> None:
    """Arriving record with identical key updates quantity and unit price."""
    source = _create_source(db_session, "Changing Source")
    service = GoldService(db_session)

    # First version of SKU-999
    _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-999",
                "warehouse": "WH-CENTRAL",
                "quantity": 10,
                "unit_price": 5.0,
            }
        ],
    )
    service.process_source_incrementally(source.id)

    inv_initial = db_session.query(GoldInventoryItem).filter_by(sku="SKU-999").first()
    assert inv_initial is not None
    assert inv_initial.available_quantity == 10
    assert inv_initial.unit_price == 5.0
    assert inv_initial.total_value == 50.0

    # Second version arriving in a later batch
    _, silvers2 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-999",
                "warehouse": "WH-CENTRAL",
                "quantity": 15,
                "unit_price": 6.0,
            }
        ],
    )
    run2 = service.process_source_incrementally(source.id)
    assert run2.records_updated == 1

    inv_updated = db_session.query(GoldInventoryItem).filter_by(sku="SKU-999").first()
    assert inv_updated is not None
    assert inv_updated.available_quantity == 15
    assert inv_updated.unit_price == 6.0
    assert inv_updated.total_value == 90.0
    assert inv_updated.last_silver_record_id == silvers2[0].id


def test_batch_processing_and_reprocessing(db_session: Session) -> None:
    """Processing by batch updates Gold and repeated batch call skips duplicates."""
    source = _create_source(db_session, "Batch Reprocess Source")
    batch, _ = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-REP1",
                "warehouse": "WH-1",
                "quantity": 4,
                "unit_price": 10.0,
            },
            {
                "sku": "SKU-REP2",
                "warehouse": "WH-1",
                "quantity": 8,
                "unit_price": 20.0,
            },
        ],
    )

    service = GoldService(db_session)
    run1 = service.process_batch_incrementally(batch.batch_id)
    assert run1.status == "succeeded"
    assert run1.records_inserted == 2

    # Rerun the same batch
    run2 = service.process_batch_incrementally(batch.batch_id)
    assert run2.status == "succeeded"
    assert run2.records_considered == 2
    assert run2.records_inserted == 0
    assert run2.records_skipped == 2


def test_late_arriving_records_with_lookback(db_session: Session) -> None:
    """Lookback window allows reprocessing records within the overlap boundary."""
    source = _create_source(db_session, "Late Source")
    _, silvers = _create_batch_with_silver(
        db_session,
        source.id,
        [{"sku": "SKU-L1", "warehouse": "WH-L", "quantity": 10, "unit_price": 2.0}],
    )

    service = GoldService(db_session)
    service.process_source_incrementally(source.id)

    # Running with lookback_window=5 re-evaluates previously processed records
    run_lookback = service.process_source_incrementally(source.id, lookback_window=5)
    assert run_lookback.records_considered == 1
    assert run_lookback.records_skipped == 1  # Unchanged, skipped cleanly


# ============================================================================
# 3. Gold Analytical Datasets & Aggregations
# ============================================================================


def test_supplier_performance_metrics_calculation(db_session: Session) -> None:
    """Supplier performance correctly aggregates valid, rejected, and pass rate."""
    source = _create_source(db_session, "Vendor Global")
    _create_batch_with_silver(
        db_session,
        source.id,
        records_data=[
            {"sku": "SKU-V1", "warehouse": "WH-V", "quantity": 10, "unit_price": 1.0},
            {"sku": "SKU-V2", "warehouse": "WH-V", "quantity": 20, "unit_price": 2.0},
            {"sku": "SKU-V3", "warehouse": "WH-V", "quantity": 30, "unit_price": 3.0},
        ],
        rejected_count=1,
    )

    service = GoldService(db_session)
    service.process_source_incrementally(source.id)

    perf = (
        db_session.query(GoldSupplierPerformance).filter_by(source_id=source.id).first()
    )
    assert perf is not None
    assert perf.total_records == 4
    assert perf.valid_records == 3
    assert perf.rejected_records == 1
    assert perf.quality_pass_rate == 75.0


def test_sales_analytics_aggregates(db_session: Session) -> None:
    """Sales summaries aggregate total revenue, volumes, and average unit price."""
    source = _create_source(db_session, "Sales Source")
    service = GoldService(db_session)

    # Ingest two separate batches selling the same SKU
    _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "PROD-X",
                "warehouse": "WH-1",
                "product_name": "Gadget X",
                "quantity": 10,
                "unit_price": 10.0,
            }
        ],
    )
    service.process_source_incrementally(source.id)

    _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "PROD-X",
                "warehouse": "WH-2",
                "product_name": "Gadget X",
                "quantity": 20,
                "unit_price": 20.0,
            }
        ],
    )
    service.process_source_incrementally(source.id)

    sales = db_session.query(GoldSalesSummary).filter_by(sku="PROD-X").first()
    assert sales is not None
    assert sales.total_quantity == 30
    assert sales.total_revenue == 500.0  # (10*10) + (20*20) = 100 + 400
    assert sales.transaction_count == 2
    assert sales.avg_unit_price == round(500.0 / 30, 2)


# ============================================================================
# 4. Transactional Reliability & Error Handling Tests
# ============================================================================


def test_deactivated_source_rejected(db_session: Session) -> None:
    """Deactivated source cannot be processed and raises HTTP 400."""
    source = _create_source(db_session, "Inactive Source", is_active=False)
    service = GoldService(db_session)

    with pytest.raises(HTTPException) as exc_info:
        service.process_source_incrementally(source.id)
    assert exc_info.value.status_code == 400
    assert "deactivated" in exc_info.value.detail.lower()


def test_concurrent_active_run_conflict_raises_409(db_session: Session) -> None:
    """Triggering processing while a run is active raises HTTP 409 Conflict."""
    source = _create_source(db_session, "Busy Source")
    active_run = GoldProcessingRun(
        source_id=source.id,
        status="running",
        started_at=datetime.now(UTC),
    )
    db_session.add(active_run)
    db_session.commit()

    service = GoldService(db_session)
    with pytest.raises(HTTPException) as exc_info:
        service.process_source_incrementally(source.id)
    assert exc_info.value.status_code == 409
    assert "currently being processed" in exc_info.value.detail.lower()


def test_failed_run_does_not_advance_watermark(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """An execution failure rolls back Gold writes and leaves watermark unchanged."""
    source = _create_source(db_session, "Fail Source")
    _create_batch_with_silver(
        db_session,
        source.id,
        [{"sku": "SKU-FAIL", "warehouse": "WH-F", "quantity": 5, "unit_price": 10.0}],
    )

    service = GoldService(db_session)

    # Monkeypatch upsert_inventory_item to raise an unexpected runtime error
    def broken_upsert(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("Simulated Database I/O Breakdown")

    monkeypatch.setattr(service.gold_repo, "upsert_inventory_item", broken_upsert)

    with pytest.raises(HTTPException):
        service.process_source_incrementally(source.id)

    # Watermark must remain at 0
    wm = db_session.query(GoldWatermark).filter_by(source_id=source.id).first()
    assert wm is not None
    assert wm.last_processed_silver_id == 0

    # No inventory items should exist
    inv = db_session.query(GoldInventoryItem).filter_by(sku="SKU-FAIL").first()
    assert inv is None

    # Failed run must be recorded and observable
    failed_run = (
        db_session.query(GoldProcessingRun)
        .filter_by(source_id=source.id, status="failed")
        .first()
    )
    assert failed_run is not None
    assert "Simulated Database I/O Breakdown" in (failed_run.error_message or "")


# ============================================================================
# 5. REST API Endpoints Tests
# ============================================================================


def test_api_process_source_and_query_endpoints(
    client: TestClient, db_session: Session
) -> None:
    """Full API integration test for source processing, watermarks & inventory."""
    source = _create_source(db_session, "API Integration Source")
    _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "API-SKU-1",
                "warehouse": "WH-EAST",
                "product_name": "API Widget",
                "quantity": 100,
                "unit_price": 2.50,
            },
        ],
    )

    # 1. Trigger process by source
    resp = client.post(
        f"/api/v1/sources/{source.id}/gold/process",
        json={"lookback_window": 0},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "succeeded"
    assert data["records_inserted"] == 1
    run_uuid = data["run_id"]

    # 2. Query run detail
    run_resp = client.get(f"/api/v1/gold/runs/{run_uuid}")
    assert run_resp.status_code == 200
    assert run_resp.json()["run_id"] == run_uuid

    # 3. Query watermarks list and single
    wm_list = client.get("/api/v1/gold/watermarks")
    assert wm_list.status_code == 200
    assert len(wm_list.json()) >= 1

    wm_single = client.get(f"/api/v1/gold/watermarks/{source.id}")
    assert wm_single.status_code == 200
    assert wm_single.json()["records_processed_total"] == 1

    # 4. Query inventory analytics with filters
    inv_resp = client.get("/api/v1/gold/inventory?sku=API-SKU")
    assert inv_resp.status_code == 200
    inv_data = inv_resp.json()
    assert inv_data["total"] == 1
    assert inv_data["items"][0]["sku"] == "API-SKU-1"
    assert inv_data["items"][0]["total_value"] == 250.0

    # 5. Query supplier performance
    supp_resp = client.get("/api/v1/gold/supplier-performance")
    assert supp_resp.status_code == 200
    supp_data = supp_resp.json()
    assert supp_data["total"] >= 1
    matching = [s for s in supp_data["items"] if s["source_id"] == source.id]
    assert len(matching) == 1
    assert matching[0]["quality_pass_rate"] == 100.0

    # 6. Query sales analytics
    sales_resp = client.get("/api/v1/gold/sales-analytics?sku=API-SKU-1")
    assert sales_resp.status_code == 200
    sales_data = sales_resp.json()
    assert sales_data["total"] == 1
    assert sales_data["items"][0]["total_revenue"] == 250.0


def test_api_process_batch_endpoint(client: TestClient, db_session: Session) -> None:
    """POST /api/v1/batches/{batch_id}/gold/process executes successfully via API."""
    source = _create_source(db_session, "Batch API Source")
    batch, _ = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "BATCH-ITEM",
                "warehouse": "WH-B",
                "quantity": 10,
                "unit_price": 5.0,
            }
        ],
    )

    resp = client.post(f"/api/v1/batches/{batch.batch_id}/gold/process")
    assert resp.status_code == 200
    assert resp.json()["status"] == "succeeded"
    assert resp.json()["records_inserted"] == 1


# ============================================================================
# 6. Alembic Migration Upgrade & Downgrade Isolated Test
# ============================================================================


def test_alembic_upgrade_and_downgrade_milestone7(
    tmp_path: pytest.TempPathFactory,
) -> None:
    """Alembic executes full upgrade to head and downgrade cycle for Milestone 7."""
    from pathlib import Path

    from alembic.config import Config

    from alembic import command

    db_path = Path(tmp_path) / "test_m7_migration.db"
    url = f"sqlite:///{db_path}"

    alembic_cfg = Config("alembic.ini")
    alembic_cfg.set_main_option("sqlalchemy.url", url)

    # 1. Upgrade to head
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(url)
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    assert "gold_watermarks" in tables
    assert "gold_processing_runs" in tables
    assert "gold_inventory_items" in tables
    assert "gold_supplier_performance" in tables
    assert "gold_sales_summary" in tables
    assert "gold_sales_contributions" in tables

    # 2. Downgrade back to M6 (revision d4e5f6a1b2c3)
    command.downgrade(alembic_cfg, "d4e5f6a1b2c3")
    inspector = inspect(engine)
    tables_after = set(inspector.get_table_names())
    assert "gold_watermarks" not in tables_after
    assert "gold_inventory_items" not in tables_after
    assert "gold_sales_contributions" not in tables_after
    assert "silver_records" in tables_after


# ============================================================================
# 7. Comprehensive M7 Invariant & Concurrency Regression Tests
# ============================================================================


def test_sales_aggregation_idempotency_all_paths(db_session: Session) -> None:
    """Verifies that no Silver record contributes more than once to Gold sales metrics.

    Tests all 8 processing paths:
    1. First source-level processing
    2. Repeated source-level processing
    3. Source-level processing with lookback
    4. Repeated batch processing
    5. Batch processing followed by source processing
    6. Source processing followed by batch processing
    7. Overlapping batches / processing ranges
    8. Retry after failed processing attempt
    """
    source = _create_source(db_session, "Sales Idempotency Source")
    service = GoldService(db_session)

    # Path 1: First source-level processing
    batch1, silvers1 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-IDEM-1",
                "warehouse": "WH-EAST",
                "product_name": "Idempotent Widget",
                "quantity": 10,
                "unit_price": 20.0,
            }
        ],
    )
    run1 = service.process_source_incrementally(source.id)
    assert run1.status == "succeeded"

    summary1 = (
        db_session.query(GoldSalesSummary)
        .filter_by(source_id=source.id, sku="SKU-IDEM-1")
        .first()
    )
    assert summary1 is not None
    assert summary1.total_quantity == 10
    assert summary1.total_revenue == 200.0
    assert summary1.transaction_count == 1
    assert summary1.avg_unit_price == 20.0

    # Verify contribution ledger has 1 entry
    contrib_count1 = (
        db_session.query(GoldSalesContribution)
        .filter_by(silver_record_id=silvers1[0].id)
        .count()
    )
    assert contrib_count1 == 1

    # Path 2: Repeated source-level processing
    run2 = service.process_source_incrementally(source.id)
    assert run2.records_considered == 0
    db_session.refresh(summary1)
    assert summary1.total_quantity == 10
    assert summary1.total_revenue == 200.0
    assert summary1.transaction_count == 1

    # Path 3: Source-level processing with lookback
    run3 = service.process_source_incrementally(source.id, lookback_window=10)
    assert run3.records_considered == 1
    assert run3.records_skipped == 1
    db_session.refresh(summary1)
    assert summary1.total_quantity == 10
    assert summary1.total_revenue == 200.0
    assert summary1.transaction_count == 1

    # Path 4: Repeated batch processing on batch 1
    run4 = service.process_batch_incrementally(batch1.id)
    assert run4.records_considered == 1
    assert run4.records_skipped == 1
    db_session.refresh(summary1)
    assert summary1.total_quantity == 10
    assert summary1.total_revenue == 200.0
    assert summary1.transaction_count == 1

    # Path 5: Batch processing followed by source processing
    batch2, silvers2 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-IDEM-1",
                "warehouse": "WH-EAST",
                "product_name": "Idempotent Widget",
                "quantity": 5,
                "unit_price": 20.0,
            }
        ],
    )
    run5a = service.process_batch_incrementally(batch2.id)
    assert run5a.records_considered == 1
    assert run5a.records_updated == 1
    db_session.refresh(summary1)
    assert summary1.total_quantity == 15
    assert summary1.total_revenue == 300.0
    assert summary1.transaction_count == 2

    # Now run source-level processing over the same range
    run5b = service.process_source_incrementally(source.id, lookback_window=10)
    assert run5b.status == "succeeded"
    db_session.refresh(summary1)
    # Sales MUST NOT be doubled!
    assert summary1.total_quantity == 15
    assert summary1.total_revenue == 300.0
    assert summary1.transaction_count == 2

    # Path 6: Source processing followed by batch processing
    batch3, silvers3 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-IDEM-1",
                "warehouse": "WH-EAST",
                "product_name": "Idempotent Widget",
                "quantity": 8,
                "unit_price": 25.0,
            }
        ],
    )
    run6a = service.process_source_incrementally(source.id)
    assert run6a.records_considered == 1
    db_session.refresh(summary1)
    assert summary1.total_quantity == 23
    assert summary1.total_revenue == 500.0
    assert summary1.transaction_count == 3

    # Now execute batch processing on batch 3
    run6b = service.process_batch_incrementally(batch3.id)
    assert run6b.records_considered == 1
    assert run6b.records_skipped == 1
    db_session.refresh(summary1)
    assert summary1.total_quantity == 23
    assert summary1.total_revenue == 500.0
    assert summary1.transaction_count == 3

    # Path 7: Overlapping ranges
    run7 = service.process_source_incrementally(source.id, lookback_window=50)
    assert run7.status == "succeeded"
    db_session.refresh(summary1)
    assert summary1.total_quantity == 23
    assert summary1.total_revenue == 500.0
    assert summary1.transaction_count == 3

    # Path 8: Retry after failed processing attempt
    batch4, silvers4 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-IDEM-1",
                "warehouse": "WH-EAST",
                "product_name": "Idempotent Widget",
                "quantity": 7,
                "unit_price": 10.0,
            }
        ],
    )
    # Simulate a transient failure during first attempt
    import unittest.mock as mock

    with mock.patch.object(
        service.gold_repo,
        "recalculate_supplier_performance",
        side_effect=RuntimeError("Simulated DB Transient Failure"),
    ):
        with pytest.raises(HTTPException) as exc_info:
            service.process_source_incrementally(source.id)
        assert exc_info.value.status_code == 500

    # Verify uncommitted partial updates were rolled back
    db_session.refresh(summary1)
    assert summary1.total_quantity == 23
    assert summary1.total_revenue == 500.0

    # Retry the operation cleanly
    retry_run = service.process_source_incrementally(source.id)
    assert retry_run.status == "succeeded"
    db_session.refresh(summary1)
    assert summary1.total_quantity == 30  # 23 + 7
    assert summary1.total_revenue == 570.0  # 500 + 70
    assert summary1.transaction_count == 4


def test_inventory_older_records_cannot_overwrite_newer_state(
    db_session: Session,
) -> None:
    """Older records cannot overwrite newer inventory state or regress lineage."""
    source = _create_source(db_session, "Inventory Ordering Source")
    service = GoldService(db_session)

    # Batch 1: Initial state (Qty: 20, Price: 5.0)
    batch1, silvers1 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-ORD",
                "warehouse": "WH-NORTH",
                "product_name": "Ordered Item",
                "quantity": 20,
                "unit_price": 5.0,
            }
        ],
    )
    service.process_source_incrementally(source.id)

    inv = (
        db_session.query(GoldInventoryItem)
        .filter_by(source_id=source.id, warehouse="WH-NORTH", sku="SKU-ORD")
        .first()
    )
    assert inv is not None
    assert inv.available_quantity == 20
    assert inv.unit_price == 5.0
    assert inv.last_silver_record_id == silvers1[0].id

    # Batch 2: Newer state (Qty: 50, Price: 8.0)
    batch2, silvers2 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {
                "sku": "SKU-ORD",
                "warehouse": "WH-NORTH",
                "product_name": "Ordered Item",
                "quantity": 50,
                "unit_price": 8.0,
            }
        ],
    )
    service.process_source_incrementally(source.id)

    db_session.refresh(inv)
    assert inv.available_quantity == 50
    assert inv.unit_price == 8.0
    assert inv.total_value == 400.0
    assert inv.last_silver_record_id == silvers2[0].id

    # Now attempt to upsert with older Silver record 1 (e.g. from Batch 1)
    item, action = service.gold_repo.upsert_inventory_item(
        source_id=source.id,
        warehouse="WH-NORTH",
        sku="SKU-ORD",
        product_name="Older Item Record",
        quantity=20,
        unit_price=5.0,
        silver_record_id=silvers1[0].id,  # Older ID
        batch_id=batch1.id,
    )
    assert action == "skipped"

    db_session.refresh(inv)
    # Newer state is preserved!
    assert inv.available_quantity == 50
    assert inv.unit_price == 8.0
    assert inv.total_value == 400.0
    assert inv.last_silver_record_id == silvers2[0].id


def test_watermark_batch_safety_does_not_skip_prior_uncurated_batches(
    db_session: Session,
) -> None:
    """Batch-level processing preserves watermark if earlier batches are uncurated."""
    source = _create_source(db_session, "Batch Safety Source")
    service = GoldService(db_session)

    # Create Batch 1 (Silver IDs 1..2)
    batch1, silvers1 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {"sku": "SKU-B1", "warehouse": "WH-1", "quantity": 10, "unit_price": 1.0},
            {"sku": "SKU-B1-2", "warehouse": "WH-1", "quantity": 5, "unit_price": 2.0},
        ],
    )
    # Create Batch 2 (Silver IDs 3..4)
    batch2, silvers2 = _create_batch_with_silver(
        db_session,
        source.id,
        [
            {"sku": "SKU-B2", "warehouse": "WH-2", "quantity": 20, "unit_price": 3.0},
            {"sku": "SKU-B2-2", "warehouse": "WH-2", "quantity": 15, "unit_price": 4.0},
        ],
    )

    wm_initial = service.gold_repo.get_or_create_watermark(source.id)
    assert wm_initial.last_processed_silver_id == 0

    # User curates Batch 2 directly (out of order, before Batch 1)
    run_b2 = service.process_batch_incrementally(batch2.id)
    assert run_b2.status == "succeeded"

    # Watermark MUST NOT jump to max(batch2) because Batch 1 is uncurated!
    db_session.refresh(wm_initial)
    assert wm_initial.last_processed_silver_id == 0

    # Now user executes source-level incremental processing
    run_source = service.process_source_incrementally(source.id)
    assert run_source.status == "succeeded"
    # Source processing must process Batch 1 and safely skip Batch 2
    assert run_source.records_considered == 4
    assert run_source.records_inserted == 2  # Batch 1's 2 new SKUs
    assert run_source.records_skipped == 2   # Batch 2's 2 SKUs already curated

    db_session.refresh(wm_initial)
    # Now that all records 1..4 have been accounted for, watermark advances to 4
    assert wm_initial.last_processed_silver_id == silvers2[-1].id
    assert wm_initial.records_processed_total == 4


def test_concurrent_watermark_creation_savepoint_safety(
    db_session: Session,
) -> None:
    """Concurrent initial watermark creation is absorbed cleanly by savepoints."""
    source = _create_source(db_session, "Concurrent Watermark Source")
    repo = GoldService(db_session).gold_repo

    # Verify no watermark exists yet
    assert repo.get_watermark_for_source(source.id) is None

    # First call provisions the watermark
    wm1 = repo.get_or_create_watermark(source.id, for_update=True)
    assert wm1 is not None
    assert wm1.source_id == source.id
    assert wm1.last_processed_silver_id == 0

    # Second call returns the existing locked row cleanly without duplicate key error
    wm2 = repo.get_or_create_watermark(source.id, for_update=True)
    assert wm2.id == wm1.id


def test_run_telemetry_and_failure_state_sanitization(
    db_session: Session,
) -> None:
    """Failed processing operations record FAILED status and sanitized errors."""
    source = _create_source(db_session, "Telemetry Failure Source")
    service = GoldService(db_session)

    _create_batch_with_silver(
        db_session,
        source.id,
        [
            {"sku": "SKU-FAIL", "warehouse": "WH-X", "quantity": 10, "unit_price": 5.0}
        ],
    )

    import unittest.mock as mock

    secret_error = "Connection failed to postgresql://user:my_secret_token@db.local:5432/datapulse"
    with mock.patch.object(
        service.gold_repo,
        "upsert_inventory_item",
        side_effect=RuntimeError(secret_error),
    ):
        with pytest.raises(HTTPException):
            service.process_source_incrementally(source.id)

    # Query latest run
    runs, _ = service.gold_repo.list_runs(source_id=source.id)
    assert len(runs) >= 1
    latest_run = runs[0]
    assert latest_run.status == "failed"
    assert latest_run.error_message is not None
    # Secret keyword must be redacted!
    assert "my_secret_token" not in latest_run.error_message
    assert "REDACTED" in latest_run.error_message

    # Watermark must remain at 0
    wm = service.gold_repo.get_watermark_for_source(source.id)
    assert wm is not None
    assert wm.last_processed_silver_id == 0

