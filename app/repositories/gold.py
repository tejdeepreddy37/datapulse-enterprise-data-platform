"""Repository for the Gold analytical layer, watermarks, and analytics."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.gold_inventory_item import GoldInventoryItem
from app.models.gold_processing_run import GoldProcessingRun
from app.models.gold_sales_contribution import GoldSalesContribution
from app.models.gold_sales_summary import GoldSalesSummary
from app.models.gold_supplier_performance import GoldSupplierPerformance
from app.models.gold_watermark import GoldWatermark
from app.models.ingestion_batch import IngestionBatch
from app.models.rejected_record import RejectedRecord
from app.models.silver_record import SilverRecord


class GoldRepository:
    """Encapsulates persistence operations for the Gold analytical layer.

    Repositories never commit or roll back transactions directly; all transaction
    boundaries belong strictly to the service layer.
    """

    def __init__(self, db: Session) -> None:
        self.db = db

    # ------------------------------------------------------------------------
    # 1. Watermark Operations
    # ------------------------------------------------------------------------

    def get_or_create_watermark(
        self,
        source_id: int,
        for_update: bool = False,
    ) -> GoldWatermark:
        """Retrieves or provisions the watermark tracking entity for a source.

        Guarantees safe concurrent initialization without duplicate key race conditions.
        Acquires a row-level lock on the persistent watermark when for_update=True.
        """
        stmt = select(GoldWatermark).where(GoldWatermark.source_id == source_id)
        is_sqlite = (
            getattr(self.db.bind, "dialect", None)
            and self.db.bind.dialect.name == "sqlite"
        )
        if for_update and not is_sqlite:
            stmt = stmt.with_for_update()

        watermark = self.db.scalars(stmt).first()
        if watermark:
            return watermark

        # Row does not exist yet: provision via savepoint to absorb races
        try:
            with self.db.begin_nested():
                watermark = GoldWatermark(
                    source_id=source_id,
                    last_processed_silver_id=0,
                    records_processed_total=0,
                    created_at=datetime.now(UTC),
                    updated_at=datetime.now(UTC),
                )
                self.db.add(watermark)
                self.db.flush()
        except IntegrityError:
            # Another transaction inserted concurrently; re-fetch with lock
            stmt = select(GoldWatermark).where(GoldWatermark.source_id == source_id)
            if for_update and not is_sqlite:
                stmt = stmt.with_for_update()
            watermark = self.db.scalars(stmt).one()

        return watermark

    def get_watermark_for_source(self, source_id: int) -> GoldWatermark | None:
        """Retrieves persistent watermark for a given source without locking."""
        stmt = select(GoldWatermark).where(GoldWatermark.source_id == source_id)
        return self.db.scalars(stmt).first()

    def list_watermarks(self) -> list[GoldWatermark]:
        """Lists all registered watermarks ordered by source_id ascending."""
        stmt = select(GoldWatermark).order_by(GoldWatermark.source_id.asc())
        return list(self.db.scalars(stmt).all())

    # ------------------------------------------------------------------------
    # 2. Run Operations
    # ------------------------------------------------------------------------

    def create_run(self, run: GoldProcessingRun) -> GoldProcessingRun:
        """Adds a new GoldProcessingRun entity to the session and flushes."""
        self.db.add(run)
        self.db.flush()
        return run

    def get_run_by_uuid(self, run_uuid: uuid.UUID) -> GoldProcessingRun | None:
        """Retrieves a processing run by public UUID."""
        stmt = select(GoldProcessingRun).where(GoldProcessingRun.run_id == run_uuid)
        return self.db.scalars(stmt).first()

    def get_active_run_for_source(self, source_id: int) -> GoldProcessingRun | None:
        """Checks if there is an active running execution for a source."""
        stmt = (
            select(GoldProcessingRun)
            .where(
                GoldProcessingRun.source_id == source_id,
                GoldProcessingRun.status == "running",
            )
            .order_by(GoldProcessingRun.id.desc())
        )
        return self.db.scalars(stmt).first()

    def get_active_run_for_batch(self, batch_id: int) -> GoldProcessingRun | None:
        """Checks if there is an active running execution for a batch."""
        stmt = (
            select(GoldProcessingRun)
            .where(
                GoldProcessingRun.batch_id == batch_id,
                GoldProcessingRun.status == "running",
            )
            .order_by(GoldProcessingRun.id.desc())
        )
        return self.db.scalars(stmt).first()

    def list_runs(
        self,
        source_id: int | None = None,
        status: str | None = None,
        skip: int = 0,
        limit: int = 50,
    ) -> tuple[list[GoldProcessingRun], int]:
        """Lists execution runs with pagination and optional filters."""
        base_query = select(GoldProcessingRun)
        count_query = select(func.count(GoldProcessingRun.id))

        if source_id is not None:
            base_query = base_query.where(GoldProcessingRun.source_id == source_id)
            count_query = count_query.where(GoldProcessingRun.source_id == source_id)
        if status is not None:
            base_query = base_query.where(GoldProcessingRun.status == status)
            count_query = count_query.where(GoldProcessingRun.status == status)

        total = self.db.scalar(count_query) or 0
        runs = list(
            self.db.scalars(
                base_query.order_by(GoldProcessingRun.id.desc())
                .offset(skip)
                .limit(limit)
            ).all()
        )
        return runs, total

    def update_run(
        self,
        run: GoldProcessingRun,
        update_data: dict[str, Any],
    ) -> GoldProcessingRun:
        """Updates attributes on a GoldProcessingRun and flushes."""
        for key, value in update_data.items():
            setattr(run, key, value)
        self.db.flush()
        return run

    # ------------------------------------------------------------------------
    # 3. Eligible Silver Records Queries
    # ------------------------------------------------------------------------

    def get_eligible_silver_records_for_source(
        self,
        source_id: int,
        last_silver_id: int,
        lookback_window: int = 0,
    ) -> list[SilverRecord]:
        """Queries eligible Silver records above the watermark threshold.

        Orders deterministically by created_at ascending, id ascending.
        """
        threshold_id = max(0, last_silver_id - lookback_window)
        stmt = (
            select(SilverRecord)
            .join(IngestionBatch, SilverRecord.batch_id == IngestionBatch.id)
            .where(
                IngestionBatch.source_id == source_id,
                SilverRecord.id > threshold_id,
            )
            .order_by(SilverRecord.created_at.asc(), SilverRecord.id.asc())
        )
        return list(self.db.scalars(stmt).all())

    def get_silver_records_for_batch(self, batch_id: int) -> list[SilverRecord]:
        """Queries Silver records belonging to a batch ordered by record_index ASC."""
        stmt = (
            select(SilverRecord)
            .where(SilverRecord.batch_id == batch_id)
            .order_by(SilverRecord.record_index.asc(), SilverRecord.id.asc())
        )
        return list(self.db.scalars(stmt).all())

    # ------------------------------------------------------------------------
    # 4. Gold Inventory Items Operations
    # ------------------------------------------------------------------------

    def get_inventory_item(
        self,
        source_id: int,
        warehouse: str,
        sku: str,
    ) -> GoldInventoryItem | None:
        """Retrieves an inventory item by its composite business key."""
        stmt = select(GoldInventoryItem).where(
            GoldInventoryItem.source_id == source_id,
            GoldInventoryItem.warehouse == warehouse,
            GoldInventoryItem.sku == sku,
        )
        return self.db.scalars(stmt).first()

    def upsert_inventory_item(
        self,
        source_id: int,
        warehouse: str,
        sku: str,
        product_name: str | None,
        quantity: int,
        unit_price: float,
        silver_record_id: int,
        batch_id: int,
    ) -> tuple[GoldInventoryItem, str]:
        """Deduplicates and upserts an inventory entity.

        Enforces natural key (source_id, warehouse, sku).
        Guarantees that older Silver records cannot overwrite newer inventory state.
        Returns (item, 'inserted' | 'updated' | 'skipped').
        """
        item = self.get_inventory_item(source_id, warehouse, sku)
        total_val = round(quantity * unit_price, 2)
        now = datetime.now(UTC)

        if not item:
            item = GoldInventoryItem(
                source_id=source_id,
                warehouse=warehouse,
                sku=sku,
                product_name=product_name,
                available_quantity=quantity,
                unit_price=unit_price,
                total_value=total_val,
                last_silver_record_id=silver_record_id,
                batch_id=batch_id,
                last_updated_at=now,
            )
            try:
                with self.db.begin_nested():
                    self.db.add(item)
                    self.db.flush()
                return item, "inserted"
            except IntegrityError:
                # Concurrent insert race for identical (source_id, warehouse, sku)
                item = self.get_inventory_item(source_id, warehouse, sku)
                if not item:
                    raise

        # If this is the exact same Silver record or an older record,
        # skip it so older records cannot overwrite newer inventory state!
        if (
            item.last_silver_record_id is not None
            and silver_record_id <= item.last_silver_record_id
        ):
            return item, "skipped"

        # Newer Silver record: update existing entity with newest state
        item.available_quantity = quantity
        item.unit_price = unit_price
        item.total_value = total_val
        if product_name:
            item.product_name = product_name
        item.last_silver_record_id = silver_record_id
        item.batch_id = batch_id
        item.last_updated_at = now
        self.db.flush()
        return item, "updated"

    def list_inventory(
        self,
        warehouse: str | None = None,
        sku: str | None = None,
        source_id: int | None = None,
        skip: int = 0,
        limit: int = 50,
    ) -> tuple[list[GoldInventoryItem], int]:
        """Lists curated inventory with pagination and filters."""
        base_query = select(GoldInventoryItem)
        count_query = select(func.count(GoldInventoryItem.id))

        if warehouse:
            base_query = base_query.where(GoldInventoryItem.warehouse == warehouse)
            count_query = count_query.where(GoldInventoryItem.warehouse == warehouse)
        if sku:
            base_query = base_query.where(GoldInventoryItem.sku.ilike(f"%{sku}%"))
            count_query = count_query.where(GoldInventoryItem.sku.ilike(f"%{sku}%"))
        if source_id is not None:
            base_query = base_query.where(GoldInventoryItem.source_id == source_id)
            count_query = count_query.where(GoldInventoryItem.source_id == source_id)

        total = self.db.scalar(count_query) or 0
        items = list(
            self.db.scalars(
                base_query.order_by(
                    GoldInventoryItem.last_updated_at.desc(),
                    GoldInventoryItem.id.desc(),
                )
                .offset(skip)
                .limit(limit)
            ).all()
        )
        return items, total

    # ------------------------------------------------------------------------
    # 5. Gold Sales Summary Operations
    # ------------------------------------------------------------------------

    def get_sales_summary(self, source_id: int, sku: str) -> GoldSalesSummary | None:
        """Retrieves sales summary by composite key (source_id, sku)."""
        stmt = select(GoldSalesSummary).where(
            GoldSalesSummary.source_id == source_id,
            GoldSalesSummary.sku == sku,
        )
        return self.db.scalars(stmt).first()

    def upsert_sales_summary(
        self,
        source_id: int,
        sku: str,
        product_name: str | None,
        quantity: int,
        unit_price: float,
        silver_record_id: int,
        batch_id: int,
    ) -> tuple[GoldSalesSummary | None, str]:
        """Aggregates sales metrics with durable, database-backed idempotency.

        Guarantees the same Silver record never contributes more than once to
        cumulative Gold sales metrics, regardless of processing path, lookback,
        or execution order.
        """
        if quantity <= 0 or unit_price <= 0:
            return None, "skipped"

        # Check durable database contribution ledger
        existing_contrib = self.db.scalars(
            select(GoldSalesContribution).where(
                GoldSalesContribution.silver_record_id == silver_record_id
            )
        ).first()

        if existing_contrib:
            # Silver record already contributed to sales aggregate - strictly idempotent
            summary = self.get_sales_summary(source_id, sku)
            return summary, "skipped"

        revenue = round(quantity * unit_price, 2)
        now = datetime.now(UTC)
        summary = self.get_sales_summary(source_id, sku)

        if not summary:
            summary = GoldSalesSummary(
                source_id=source_id,
                sku=sku,
                product_name=product_name,
                total_quantity=quantity,
                total_revenue=revenue,
                transaction_count=1,
                avg_unit_price=unit_price,
                last_transaction_at=now,
            )
            try:
                with self.db.begin_nested():
                    self.db.add(summary)
                    self.db.flush()
                action = "inserted"
            except IntegrityError:
                # Concurrent insert race for identical (source_id, sku)
                summary = self.get_sales_summary(source_id, sku)
                if not summary:
                    raise
                summary.total_quantity += quantity
                summary.total_revenue = round(summary.total_revenue + revenue, 2)
                summary.transaction_count += 1
                summary.avg_unit_price = (
                    round(summary.total_revenue / summary.total_quantity, 2)
                    if summary.total_quantity > 0
                    else unit_price
                )
                if product_name:
                    summary.product_name = product_name
                summary.last_transaction_at = now
                self.db.flush()
                action = "updated"
        else:
            summary.total_quantity += quantity
            summary.total_revenue = round(summary.total_revenue + revenue, 2)
            summary.transaction_count += 1
            summary.avg_unit_price = (
                round(summary.total_revenue / summary.total_quantity, 2)
                if summary.total_quantity > 0
                else unit_price
            )
            if product_name:
                summary.product_name = product_name
            summary.last_transaction_at = now
            self.db.flush()
            action = "updated"

        # Record contribution in the same transaction with unique constraint protection
        contribution = GoldSalesContribution(
            silver_record_id=silver_record_id,
            summary_id=summary.id,
            source_id=source_id,
            batch_id=batch_id,
            sku=sku,
            quantity=quantity,
            revenue=revenue,
            unit_price=unit_price,
            created_at=now,
        )
        self.db.add(contribution)
        self.db.flush()
        return summary, action

    def list_sales_summary(
        self,
        sku: str | None = None,
        source_id: int | None = None,
        skip: int = 0,
        limit: int = 50,
    ) -> tuple[list[GoldSalesSummary], int]:
        """Lists sales summaries with pagination and filters."""
        base_query = select(GoldSalesSummary)
        count_query = select(func.count(GoldSalesSummary.id))

        if sku:
            base_query = base_query.where(GoldSalesSummary.sku.ilike(f"%{sku}%"))
            count_query = count_query.where(GoldSalesSummary.sku.ilike(f"%{sku}%"))
        if source_id is not None:
            base_query = base_query.where(GoldSalesSummary.source_id == source_id)
            count_query = count_query.where(GoldSalesSummary.source_id == source_id)

        total = self.db.scalar(count_query) or 0
        items = list(
            self.db.scalars(
                base_query.order_by(
                    GoldSalesSummary.total_revenue.desc(),
                    GoldSalesSummary.id.desc(),
                )
                .offset(skip)
                .limit(limit)
            ).all()
        )
        return items, total

    # ------------------------------------------------------------------------
    # 6. Supplier Performance Operations
    # ------------------------------------------------------------------------

    def recalculate_supplier_performance(
        self,
        source_id: int,
        source_name: str,
    ) -> GoldSupplierPerformance:
        """Aggregates quality pass metrics from all batches belonging to this source."""
        # Query total Silver records
        valid_stmt = (
            select(func.count(SilverRecord.id))
            .join(IngestionBatch, SilverRecord.batch_id == IngestionBatch.id)
            .where(IngestionBatch.source_id == source_id)
        )
        valid_count = self.db.scalar(valid_stmt) or 0

        # Query total Rejected records
        rejected_stmt = (
            select(func.count(RejectedRecord.id))
            .join(IngestionBatch, RejectedRecord.batch_id == IngestionBatch.id)
            .where(IngestionBatch.source_id == source_id)
        )
        rejected_count = self.db.scalar(rejected_stmt) or 0

        total_records = valid_count + rejected_count
        pass_rate = (
            round((valid_count / total_records * 100.0), 2)
            if total_records > 0
            else 0.0
        )

        stmt = select(GoldSupplierPerformance).where(
            GoldSupplierPerformance.source_id == source_id
        )
        perf = self.db.scalars(stmt).first()
        now = datetime.now(UTC)

        if not perf:
            perf = GoldSupplierPerformance(
                source_id=source_id,
                source_name=source_name,
                total_records=total_records,
                valid_records=valid_count,
                rejected_records=rejected_count,
                quality_pass_rate=pass_rate,
                last_processed_at=now,
            )
            try:
                with self.db.begin_nested():
                    self.db.add(perf)
                    self.db.flush()
            except IntegrityError:
                # Concurrent insert race for identical source_id
                perf = self.db.scalars(stmt).one()
                perf.source_name = source_name
                perf.total_records = total_records
                perf.valid_records = valid_count
                perf.rejected_records = rejected_count
                perf.quality_pass_rate = pass_rate
                perf.last_processed_at = now
                self.db.flush()
        else:
            perf.source_name = source_name
            perf.total_records = total_records
            perf.valid_records = valid_count
            perf.rejected_records = rejected_count
            perf.quality_pass_rate = pass_rate
            perf.last_processed_at = now
            self.db.flush()

        return perf

    def list_supplier_performance(self) -> list[GoldSupplierPerformance]:
        """Lists supplier performance metrics ordered by quality pass rate."""
        stmt = select(GoldSupplierPerformance).order_by(
            GoldSupplierPerformance.quality_pass_rate.desc(),
            GoldSupplierPerformance.source_name.asc(),
        )
        return list(self.db.scalars(stmt).all())
