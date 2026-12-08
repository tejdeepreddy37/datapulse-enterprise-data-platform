"""Service coordinating incremental processing, deduplication, and watermarks."""

import logging
import re
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.gold_processing_run import GoldProcessingRun
from app.models.ingestion_batch import IngestionBatch
from app.models.silver_record import SilverRecord
from app.repositories.batch import BatchRepository
from app.repositories.data_source import DataSourceRepository
from app.repositories.gold import GoldRepository

logger = logging.getLogger(__name__)


class GoldService:
    """Orchestrates incremental processing of Silver records into Gold."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.gold_repo = GoldRepository(db)
        self.batch_repo = BatchRepository(db)
        self.source_repo = DataSourceRepository(db)

    def _sanitize_error_message(self, message: str) -> str:
        """Strips credentials and sensitive keywords from error messages."""
        sanitized = re.sub(r"://([^:]+):([^@]+)@", r"://\1:***REDACTED***@", message)
        for kw in ("token", "key", "secret", "password", "auth", "credential"):
            sanitized = re.sub(
                rf"({kw}['\"]?\s*[:=]\s*['\"]?)([^'\"\s,\)]+)",
                r"\1***REDACTED***",
                sanitized,
                flags=re.IGNORECASE,
            )
        return sanitized

    def _extract_supply_chain_attributes(
        self,
        record: SilverRecord,
        source_id: int,
    ) -> tuple[str, str, str | None, int, float]:
        """Extracts supply chain inventory attributes from Silver data.

        Returns (sku, warehouse, product_name, quantity, unit_price).
        """
        data: dict[str, Any] = record.standardized_data or {}

        # 1. SKU extraction with fallback
        sku = (
            data.get("sku")
            or data.get("product_id")
            or data.get("item_id")
            or data.get("id")
        )
        if not sku:
            sku = f"SRC-{source_id}_REC-{record.id}"
        sku_str = str(sku).strip()

        # 2. Warehouse extraction with fallback
        warehouse = (
            data.get("warehouse")
            or data.get("facility")
            or data.get("location")
            or data.get("wh")
            or "DEFAULT-WH"
        )
        warehouse_str = str(warehouse).strip()

        # 3. Product Name extraction
        product_name = (
            data.get("product_name")
            or data.get("name")
            or data.get("description")
            or data.get("title")
        )
        product_name_str = (
            str(product_name).strip() if product_name is not None else None
        )

        # 4. Quantity extraction
        raw_qty = (
            data.get("quantity")
            or data.get("qty")
            or data.get("available_quantity")
            or 0
        )
        try:
            quantity = max(0, int(raw_qty))
        except (ValueError, TypeError):
            quantity = 0

        # 5. Unit Price extraction
        raw_price = (
            data.get("unit_price") or data.get("price") or data.get("cost") or 0.0
        )
        try:
            unit_price = max(0.0, round(float(raw_price), 2))
        except (ValueError, TypeError):
            unit_price = 0.0

        return sku_str, warehouse_str, product_name_str, quantity, unit_price

    def _record_run_failure(
        self,
        source_id: int | None,
        batch_id: int | None,
        watermark_before: int | None,
        error: Exception,
    ) -> None:
        """Safely persists a processing run failure in a dedicated transaction."""
        safe_msg = self._sanitize_error_message(str(error))
        try:
            run = GoldProcessingRun(
                source_id=source_id,
                batch_id=batch_id,
                status="failed",
                records_considered=0,
                records_inserted=0,
                records_updated=0,
                records_skipped=0,
                records_failed=0,
                watermark_before=watermark_before,
                watermark_after=watermark_before,
                started_at=datetime.now(UTC),
                completed_at=datetime.now(UTC),
                error_message=safe_msg,
            )
            self.db.add(run)
            self.db.commit()
        except Exception:
            self.db.rollback()
            logger.exception("Failed to persist run failure status")

    def process_source_incrementally(
        self,
        source_id: int,
        lookback_window: int = 0,
    ) -> GoldProcessingRun:
        """Processes eligible Silver records for a source incrementally."""
        source = self.source_repo.get_by_id(source_id)
        if not source:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Data source with ID '{source_id}' not found.",
            )
        if not source.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Data source '{source.name}' (ID: {source_id}) is deactivated.",
            )

        # Prevent concurrent active processing for this source
        active_run = self.gold_repo.get_active_run_for_source(source_id)
        if active_run:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Source ID '{source_id}' is currently being processed "
                    f"by run '{active_run.run_id}'."
                ),
            )

        # Phase 1: Initialize watermark and record RUNNING state
        watermark = self.gold_repo.get_or_create_watermark(source_id, for_update=True)
        watermark_before = watermark.last_processed_silver_id

        run = GoldProcessingRun(
            source_id=source_id,
            batch_id=None,
            status="running",
            records_considered=0,
            records_inserted=0,
            records_updated=0,
            records_skipped=0,
            records_failed=0,
            watermark_before=watermark_before,
            watermark_after=watermark_before,
            started_at=datetime.now(UTC),
            completed_at=None,
            error_message=None,
        )
        try:
            self.gold_repo.create_run(run)
            self.db.flush()
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Concurrent run conflict for source ID '{source_id}'.",
            ) from None

        # Phase 2: Fetch eligible records and perform atomic Gold updates
        try:
            eligible_records = self.gold_repo.get_eligible_silver_records_for_source(
                source_id=source_id,
                last_silver_id=watermark_before,
                lookback_window=lookback_window,
            )

            inserted = 0
            updated = 0
            skipped = 0
            max_silver_id = watermark_before

            for record in eligible_records:
                sku, wh, name, qty, price = self._extract_supply_chain_attributes(
                    record, source_id
                )
                _, action = self.gold_repo.upsert_inventory_item(
                    source_id=source_id,
                    warehouse=wh,
                    sku=sku,
                    product_name=name,
                    quantity=qty,
                    unit_price=price,
                    silver_record_id=record.id,
                    batch_id=record.batch_id,
                )
                if action == "inserted":
                    inserted += 1
                elif action == "updated":
                    updated += 1
                elif action == "skipped":
                    skipped += 1

                # Update sales metrics if transaction includes quantity
                if qty > 0 and price > 0:
                    self.gold_repo.upsert_sales_summary(
                        source_id=source_id,
                        sku=sku,
                        product_name=name,
                        quantity=qty,
                        unit_price=price,
                        silver_record_id=record.id,
                        batch_id=record.batch_id,
                    )

                if record.id > max_silver_id:
                    max_silver_id = record.id

            # Recalculate source quality & supplier benchmarks
            self.gold_repo.recalculate_supplier_performance(source_id, source.name)

            # Advance watermark monotonically
            watermark.last_processed_silver_id = max(
                watermark.last_processed_silver_id, max_silver_id
            )
            # Recompute exact distinct records processed total
            total_distinct = (
                self.db.scalar(
                    select(func.count(SilverRecord.id))
                    .join(
                        IngestionBatch,
                        SilverRecord.batch_id == IngestionBatch.id,
                    )
                    .where(
                        IngestionBatch.source_id == source_id,
                        SilverRecord.id <= watermark.last_processed_silver_id,
                    )
                )
                or 0
            )
            watermark.records_processed_total = total_distinct
            watermark.updated_at = datetime.now(UTC)

            # Mark run succeeded
            self.gold_repo.update_run(
                run=run,
                update_data={
                    "status": "succeeded",
                    "records_considered": len(eligible_records),
                    "records_inserted": inserted,
                    "records_updated": updated,
                    "records_skipped": skipped,
                    "records_failed": 0,
                    "watermark_after": watermark.last_processed_silver_id,
                    "completed_at": datetime.now(UTC),
                    "error_message": None,
                },
            )
            self.db.commit()
            self.db.refresh(run)
            return run
        except Exception as exc:
            self.db.rollback()
            self._record_run_failure(
                source_id=source_id,
                batch_id=None,
                watermark_before=watermark_before,
                error=exc,
            )
            if isinstance(exc, HTTPException):
                raise exc
            logger.exception("Incremental processing failed for source %s", source_id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=self._sanitize_error_message(
                    f"Incremental processing failed: {exc}"
                ),
            ) from None

    def process_batch_incrementally(
        self,
        batch_id: int | uuid.UUID,
    ) -> GoldProcessingRun:
        """Processes Silver records associated with a specific ingestion batch."""
        if isinstance(batch_id, uuid.UUID):
            batch = self.batch_repo.get_batch_by_uuid(batch_id, for_update=True)
        else:
            batch = self.batch_repo.get_batch_by_id(batch_id, for_update=True)

        if not batch:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Ingestion batch '{batch_id}' not found.",
            )
        if batch.status != "succeeded":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Batch '{batch.batch_id}' status is '{batch.status}', "
                    "expected 'succeeded'."
                ),
            )

        source = batch.source
        source_id = batch.source_id

        # Prevent concurrent active processing for this batch
        active_run = self.gold_repo.get_active_run_for_batch(batch.id)
        if active_run:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Batch ID '{batch.batch_id}' is currently being processed "
                    f"by run '{active_run.run_id}'."
                ),
            )

        # Phase 1: Initialize watermark and record RUNNING state
        watermark = self.gold_repo.get_or_create_watermark(source_id, for_update=True)
        watermark_before = watermark.last_processed_silver_id

        run = GoldProcessingRun(
            source_id=source_id,
            batch_id=batch.id,
            status="running",
            records_considered=0,
            records_inserted=0,
            records_updated=0,
            records_skipped=0,
            records_failed=0,
            watermark_before=watermark_before,
            watermark_after=watermark_before,
            started_at=datetime.now(UTC),
            completed_at=None,
            error_message=None,
        )
        try:
            self.gold_repo.create_run(run)
            self.db.flush()
        except IntegrityError:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Concurrent run conflict for batch ID '{batch.batch_id}'.",
            ) from None

        # Phase 2: Fetch batch Silver records and perform atomic Gold updates
        try:
            silver_records = self.gold_repo.get_silver_records_for_batch(batch.id)

            inserted = 0
            updated = 0
            skipped = 0
            max_silver_id = watermark_before

            for record in silver_records:
                sku, wh, name, qty, price = self._extract_supply_chain_attributes(
                    record, source_id
                )
                _, action = self.gold_repo.upsert_inventory_item(
                    source_id=source_id,
                    warehouse=wh,
                    sku=sku,
                    product_name=name,
                    quantity=qty,
                    unit_price=price,
                    silver_record_id=record.id,
                    batch_id=record.batch_id,
                )
                if action == "inserted":
                    inserted += 1
                elif action == "updated":
                    updated += 1
                elif action == "skipped":
                    skipped += 1

                if qty > 0 and price > 0:
                    self.gold_repo.upsert_sales_summary(
                        source_id=source_id,
                        sku=sku,
                        product_name=name,
                        quantity=qty,
                        unit_price=price,
                        silver_record_id=record.id,
                        batch_id=record.batch_id,
                    )

                if record.id > max_silver_id:
                    max_silver_id = record.id

            # Recalculate supplier benchmarks
            source_name = source.name if source else f"Source #{source_id}"
            self.gold_repo.recalculate_supplier_performance(source_id, source_name)

            # Advance source watermark safely:
            # Check if there are any uncurated prior Silver records for this source.
            # Advancing watermark past uncurated records would permanently skip them.
            if silver_records:
                min_silver_id = min(r.id for r in silver_records)
                unprocessed_prior = (
                    self.db.scalar(
                        select(func.count(SilverRecord.id))
                        .join(
                            IngestionBatch,
                            SilverRecord.batch_id == IngestionBatch.id,
                        )
                        .where(
                            IngestionBatch.source_id == source_id,
                            SilverRecord.id > watermark_before,
                            SilverRecord.id < min_silver_id,
                        )
                    )
                    or 0
                )

                if unprocessed_prior == 0:
                    # Contiguous with watermark frontier - safe to advance
                    watermark.last_processed_silver_id = max(
                        watermark.last_processed_silver_id, max_silver_id
                    )
                    # Recompute exact distinct records processed total
                    total_distinct = (
                        self.db.scalar(
                            select(func.count(SilverRecord.id))
                            .join(
                                IngestionBatch,
                                SilverRecord.batch_id == IngestionBatch.id,
                            )
                            .where(
                                IngestionBatch.source_id == source_id,
                                SilverRecord.id <= watermark.last_processed_silver_id,
                            )
                        )
                        or 0
                    )
                    watermark.records_processed_total = total_distinct
                    watermark.updated_at = datetime.now(UTC)
                else:
                    logger.info(
                        "Batch %s has %d prior uncurated records for source %s; "
                        "preserving watermark at %d",
                        batch.id,
                        unprocessed_prior,
                        source_id,
                        watermark.last_processed_silver_id,
                    )

            # Mark run succeeded
            self.gold_repo.update_run(
                run=run,
                update_data={
                    "status": "succeeded",
                    "records_considered": len(silver_records),
                    "records_inserted": inserted,
                    "records_updated": updated,
                    "records_skipped": skipped,
                    "records_failed": 0,
                    "watermark_after": watermark.last_processed_silver_id,
                    "completed_at": datetime.now(UTC),
                    "error_message": None,
                },
            )
            self.db.commit()
            self.db.refresh(run)
            return run
        except Exception as exc:
            self.db.rollback()
            self._record_run_failure(
                source_id=source_id,
                batch_id=batch.id,
                watermark_before=watermark_before,
                error=exc,
            )
            if isinstance(exc, HTTPException):
                raise exc
            logger.exception("Batch processing failed for batch %s", batch.id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=self._sanitize_error_message(f"Batch processing failed: {exc}"),
            ) from None
