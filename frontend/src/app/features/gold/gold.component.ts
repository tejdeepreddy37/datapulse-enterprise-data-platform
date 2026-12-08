import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { GoldService } from '../../core/services/gold.service';
import { SourceService } from '../../core/services/source.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import {
  GoldInventoryItem,
  GoldProcessingRun,
  GoldSalesSummary,
  GoldSupplierPerformance,
  GoldWatermark,
} from '../../core/models/gold.model';
import { DataSource } from '../../core/models/source.model';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

@Component({
  selector: 'app-gold',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    JsonViewerComponent,
    TimeAgoPipe,
  ],
  template: `
    <div class="gold-page">
      <!-- Header -->
      <div class="page-header">
        <div>
          <div class="flex items-center gap-2 mb-1">
            <span class="gold-badge">STAGE 5: GOLD LAYER (M7)</span>
            <span class="badge-status-active">OPERATIONAL</span>
          </div>
          <h1 class="page-title">Gold Layer — Curated Analytics & Incremental Engine</h1>
          <p class="page-subtitle">
            Curated analytical supply chain datasets, deterministic deduplication, and high-watermark progress tracking
          </p>
        </div>
        <div class="header-actions">
          <button class="btn btn-outline btn-sm" (click)="loadAllData()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="mr-1">
              <path d="M23 4v6h-6"></path>
              <path d="M1 20v-6h6"></path>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
            Refresh
          </button>
        </div>
      </div>

      <!-- Tab Navigation -->
      <div class="tab-nav-bar mb-4">
        <button
          class="tab-btn"
          [class.active]="activeTab === 'analytics'"
          (click)="setActiveTab('analytics')"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="mr-1.5">
            <line x1="18" y1="20" x2="18" y2="10"></line>
            <line x1="12" y1="20" x2="12" y2="4"></line>
            <line x1="6" y1="20" x2="6" y2="14"></line>
          </svg>
          Curated Analytics Workspace
        </button>
        <button
          class="tab-btn"
          [class.active]="activeTab === 'processing'"
          (click)="setActiveTab('processing')"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="mr-1.5">
            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
            <polyline points="2 17 12 22 22 17"></polyline>
            <polyline points="2 12 12 17 22 12"></polyline>
          </svg>
          Incremental Engine & Watermarks
        </button>
      </div>

      <!-- ============================================================= -->
      <!-- TAB 1: CURATED ANALYTICS WORKSPACE                           -->
      <!-- ============================================================= -->
      <div *ngIf="activeTab === 'analytics'" class="tab-content">
        <!-- 4 KPI Ribbon -->
        <div class="kpi-grid mb-4">
          <div class="kpi-card">
            <div class="kpi-label">TOTAL INVENTORY VALUE</div>
            <div class="kpi-value text-emerald">
              {{ totalInventoryValue | currency:'INR':'₹':'1.2-2' }}
            </div>
            <div class="kpi-subtext">Across all monitored facilities</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">CURATED ACTIVE SKUS</div>
            <div class="kpi-value text-cyan">{{ distinctSKUsCount }}</div>
            <div class="kpi-subtext">Deduplicated business keys</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">TOP SUPPLIER PASS RATE</div>
            <div class="kpi-value text-blue">{{ topSupplierPassRate }}%</div>
            <div class="kpi-subtext">Verified quality pass percentage</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">AGGREGATED REVENUE</div>
            <div class="kpi-value text-purple">
              {{ totalGoldRevenue | currency:'INR':'₹':'1.2-2' }}
            </div>
            <div class="kpi-subtext">{{ totalUnitsSold }} total units processed</div>
          </div>
        </div>

        <!-- Supplier / Source Performance Section -->
        <div class="card mb-4">
          <div class="card-header">
            <div class="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-blue-400">
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="8.5" cy="7" r="4"></circle>
                <polyline points="17 11 19 13 23 9"></polyline>
              </svg>
              <h2 class="card-title">Supplier & Source Quality Benchmarks</h2>
            </div>
            <span class="text-xs text-slate-400">Aggregated from Bronze & Silver runs</span>
          </div>
          <div class="card-body p-0">
            <div *ngIf="supplierPerformance.length === 0" class="p-6 text-center text-slate-400 text-sm">
              No supplier benchmarks recorded yet. Execute ingestion and incremental processing to populate.
            </div>
            <div *ngIf="supplierPerformance.length > 0" class="supplier-grid p-4">
              <div *ngFor="let s of supplierPerformance" class="supplier-card">
                <div class="supplier-card-header">
                  <div class="font-semibold text-white text-sm">{{ s.source_name }}</div>
                  <span class="badge badge-subtle">ID #{{ s.source_id }}</span>
                </div>
                <div class="supplier-pass-gauge mt-3">
                  <div class="flex justify-between text-xs mb-1">
                    <span class="text-slate-400">Quality Pass Rate</span>
                    <span class="font-mono font-bold" [ngClass]="s.quality_pass_rate >= 80 ? 'text-emerald' : 'text-amber'">
                      {{ s.quality_pass_rate }}%
                    </span>
                  </div>
                  <div class="progress-bar-bg">
                    <div
                      class="progress-bar-fill"
                      [style.width.%]="s.quality_pass_rate"
                      [ngClass]="s.quality_pass_rate >= 80 ? 'bg-emerald-500' : 'bg-amber-500'"
                    ></div>
                  </div>
                </div>
                <div class="supplier-stats mt-3 flex justify-between text-xs text-slate-300">
                  <div>Valid: <span class="text-emerald font-semibold">{{ s.valid_records }}</span></div>
                  <div>Quarantined: <span class="text-rose font-semibold">{{ s.rejected_records }}</span></div>
                  <div>Total: <span class="text-slate-400 font-semibold">{{ s.total_records }}</span></div>
                </div>
                <div class="supplier-footer mt-2 text-right text-slate-500 text-2xs">
                  Updated: {{ s.last_processed_at | timeAgo }}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Inventory Analytics Table -->
        <div class="card mb-4">
          <div class="card-header flex justify-between items-center">
            <div class="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-cyan-400">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                <line x1="12" y1="22.08" x2="12" y2="12"></line>
              </svg>
              <h2 class="card-title">Curated Inventory Datasets (Deduplicated)</h2>
            </div>
            <!-- Search & Filters -->
            <div class="flex items-center gap-2">
              <input
                type="text"
                class="form-control form-control-sm text-xs"
                placeholder="Search SKU..."
                [(ngModel)]="skuSearch"
                (ngModelChange)="onInventoryFilterChange()"
                style="width: 160px;"
              />
              <select
                class="form-select form-select-sm text-xs"
                [(ngModel)]="warehouseFilter"
                (ngModelChange)="onInventoryFilterChange()"
                style="width: 140px;"
              >
                <option value="">All Warehouses</option>
                <option *ngFor="let wh of availableWarehouses" [value]="wh">{{ wh }}</option>
              </select>
            </div>
          </div>
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>PRODUCT NAME</th>
                    <th>WAREHOUSE</th>
                    <th class="text-right">AVAILABLE QTY</th>
                    <th class="text-right">UNIT PRICE</th>
                    <th class="text-right">TOTAL VALUE</th>
                    <th>SILVER LINEAGE</th>
                    <th>LAST UPDATED</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngIf="inventoryItems.length === 0">
                    <td colspan="8" class="text-center py-6 text-slate-400 text-sm">
                      No curated inventory records found for current filter criteria.
                    </td>
                  </tr>
                  <tr *ngFor="let item of inventoryItems">
                    <td>
                      <span class="font-mono text-cyan font-bold">{{ item.sku }}</span>
                    </td>
                    <td class="text-slate-300">
                      {{ item.product_name || 'Standard Supply Item' }}
                    </td>
                    <td>
                      <span class="badge badge-subtle">{{ item.warehouse }}</span>
                    </td>
                    <td class="text-right font-mono font-semibold">
                      {{ item.available_quantity }}
                    </td>
                    <td class="text-right font-mono text-slate-300">
                      {{ item.unit_price | currency:'INR':'₹':'1.2-2' }}
                    </td>
                    <td class="text-right font-mono font-bold text-emerald">
                      {{ item.total_value | currency:'INR':'₹':'1.2-2' }}
                    </td>
                    <td>
                      <a
                        [routerLink]="['/silver']"
                        [queryParams]="{ batchId: item.batch_id }"
                        class="lineage-link"
                        title="Inspect Silver record"
                      >
                        Silver #{{ item.last_silver_record_id }} →
                      </a>
                    </td>
                    <td class="text-slate-400 text-xs">
                      {{ item.last_updated_at | timeAgo }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- Sales Analytics Table -->
        <div class="card">
          <div class="card-header">
            <div class="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-purple-400">
                <circle cx="9" cy="21" r="1"></circle>
                <circle cx="20" cy="21" r="1"></circle>
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
              </svg>
              <h2 class="card-title">Aggregated Sales & Transaction Analytics</h2>
            </div>
            <span class="text-xs text-slate-400">Curated revenue volume & product velocity</span>
          </div>
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>PRODUCT</th>
                    <th class="text-right">UNITS SOLD</th>
                    <th class="text-right">TOTAL REVENUE</th>
                    <th class="text-right">TX COUNT</th>
                    <th class="text-right">AVG UNIT PRICE</th>
                    <th>LAST TRANSACTION</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngIf="salesSummaries.length === 0">
                    <td colspan="7" class="text-center py-6 text-slate-400 text-sm">
                      No sales transaction summaries recorded yet.
                    </td>
                  </tr>
                  <tr *ngFor="let s of salesSummaries">
                    <td>
                      <span class="font-mono text-purple font-bold">{{ s.sku }}</span>
                    </td>
                    <td class="text-slate-300">{{ s.product_name || 'Standard Item' }}</td>
                    <td class="text-right font-mono font-semibold">{{ s.total_quantity }}</td>
                    <td class="text-right font-mono font-bold text-emerald">
                      {{ s.total_revenue | currency:'INR':'₹':'1.2-2' }}
                    </td>
                    <td class="text-right font-mono">{{ s.transaction_count }}</td>
                    <td class="text-right font-mono text-slate-300">
                      {{ s.avg_unit_price | currency:'INR':'₹':'1.2-2' }}
                    </td>
                    <td class="text-slate-400 text-xs">{{ s.last_transaction_at | timeAgo }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- ============================================================= -->
      <!-- TAB 2: INCREMENTAL ENGINE & WATERMARKS                        -->
      <!-- ============================================================= -->
      <div *ngIf="activeTab === 'processing'" class="tab-content">
        <!-- Trigger Incremental Execution Card -->
        <div class="card mb-4">
          <div class="card-header">
            <div class="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-emerald-400">
                <polygon points="5 3 19 12 5 21 5 3"></polygon>
              </svg>
              <h2 class="card-title">Trigger Incremental Execution Engine</h2>
            </div>
            <span class="text-xs text-slate-400">Exactly-once watermark advancement</span>
          </div>
          <div class="card-body">
            <div class="trigger-grid">
              <!-- Source incremental trigger -->
              <div class="trigger-box">
                <h3 class="text-sm font-semibold text-white mb-2">Incremental Execution by Source</h3>
                <p class="text-xs text-slate-400 mb-3">
                  Pulls eligible Silver records above the high watermark for the selected data source.
                </p>
                <div class="flex items-center gap-3">
                  <select
                    class="form-select form-select-sm text-xs flex-1"
                    [(ngModel)]="selectedSourceId"
                  >
                    <option [ngValue]="null">Select Data Source...</option>
                    <option *ngFor="let src of sources" [ngValue]="src.id">
                      #{{ src.id }} — {{ src.name }} ({{ src.source_type | uppercase }})
                    </option>
                  </select>
                  <div class="flex items-center gap-1">
                    <label class="text-2xs text-slate-400 whitespace-nowrap">Lookback:</label>
                    <input
                      type="number"
                      class="form-control form-control-sm text-xs font-mono"
                      [(ngModel)]="lookbackWindow"
                      min="0"
                      max="100"
                      style="width: 60px;"
                    />
                  </div>
                  <button
                    class="btn btn-primary btn-sm whitespace-nowrap"
                    [disabled]="!selectedSourceId || isProcessing"
                    (click)="triggerSourceProcessing()"
                  >
                    <span *ngIf="!isProcessing">▶ Run Processing</span>
                    <span *ngIf="isProcessing">Executing...</span>
                  </button>
                </div>
              </div>

              <!-- Batch trigger -->
              <div class="trigger-box">
                <h3 class="text-sm font-semibold text-white mb-2">Direct Batch Curated Ingestion</h3>
                <p class="text-xs text-slate-400 mb-3">
                  Curates Silver records from a specific Ingestion Batch into Gold.
                </p>
                <div class="flex items-center gap-2">
                  <input
                    type="text"
                    class="form-control form-control-sm text-xs font-mono flex-1"
                    placeholder="Enter Batch UUID or ID..."
                    [(ngModel)]="selectedBatchId"
                  />
                  <button
                    class="btn btn-outline btn-sm whitespace-nowrap"
                    [disabled]="!selectedBatchId || isProcessing"
                    (click)="triggerBatchProcessing()"
                  >
                    Curate Batch
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Persistent High Watermarks Table -->
        <div class="card mb-4">
          <div class="card-header flex justify-between items-center">
            <div class="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-amber-400">
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
              </svg>
              <h2 class="card-title">Persistent High Watermarks (PostgreSQL)</h2>
            </div>
            <span class="badge badge-subtle">Durable Incremental State</span>
          </div>
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>SOURCE ID</th>
                    <th>SOURCE NAME</th>
                    <th class="text-right">HIGH WATERMARK (SILVER ID)</th>
                    <th class="text-right">TOTAL RECORDS PROCESSED</th>
                    <th>LAST EVENT TIMESTAMP</th>
                    <th>WATERMARK UPDATED</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngIf="watermarks.length === 0">
                    <td colspan="6" class="text-center py-6 text-slate-400 text-sm">
                      No watermarks registered yet. Execute an incremental job to create the initial watermark.
                    </td>
                  </tr>
                  <tr *ngFor="let wm of watermarks">
                    <td>
                      <span class="badge badge-subtle">#{{ wm.source_id }}</span>
                    </td>
                    <td class="font-semibold text-white">
                      {{ getSourceName(wm.source_id) }}
                    </td>
                    <td class="text-right font-mono font-bold text-amber">
                      {{ wm.last_processed_silver_id }}
                    </td>
                    <td class="text-right font-mono font-semibold text-slate-200">
                      {{ wm.records_processed_total }}
                    </td>
                    <td class="text-slate-400 text-xs">
                      {{ wm.last_event_time ? (wm.last_event_time | date:'yyyy-MM-dd HH:mm:ss') : 'Automatic (Record Index)' }}
                    </td>
                    <td class="text-slate-400 text-xs">
                      {{ wm.updated_at | timeAgo }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- Incremental Processing Run History -->
        <div class="card">
          <div class="card-header">
            <div class="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-blue-400">
                <circle cx="12" cy="12" r="10"></circle>
                <polyline points="12 6 12 12 16 14"></polyline>
              </svg>
              <h2 class="card-title">Processing Execution Telemetry & Run History</h2>
            </div>
            <span class="text-xs text-slate-400">{{ runs.length }} Total Runs Recorded</span>
          </div>
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>RUN UUID</th>
                    <th>SCOPE</th>
                    <th>STATUS</th>
                    <th class="text-right">CONSIDERED</th>
                    <th class="text-right">INSERTED</th>
                    <th class="text-right">UPDATED</th>
                    <th class="text-right">SKIPPED</th>
                    <th>WATERMARK DELTA</th>
                    <th>STARTED</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngIf="runs.length === 0">
                    <td colspan="10" class="text-center py-6 text-slate-400 text-sm">
                      No processing run history found.
                    </td>
                  </tr>
                  <tr *ngFor="let run of runs">
                    <td>
                      <span class="font-mono text-cyan text-xs">{{ run.run_id | slice:0:8 }}...</span>
                    </td>
                    <td>
                      <span *ngIf="run.source_id" class="badge badge-subtle">Source #{{ run.source_id }}</span>
                      <span *ngIf="run.batch_id" class="badge badge-subtle">Batch #{{ run.batch_id }}</span>
                      <span *ngIf="!run.source_id && !run.batch_id" class="text-slate-500 text-xs">Global</span>
                    </td>
                    <td>
                      <span
                        class="status-pill"
                        [ngClass]="{
                          'pill-success': run.status === 'succeeded',
                          'pill-running': run.status === 'running',
                          'pill-failed': run.status === 'failed'
                        }"
                      >
                        {{ run.status | uppercase }}
                      </span>
                    </td>
                    <td class="text-right font-mono font-semibold">{{ run.records_considered }}</td>
                    <td class="text-right font-mono text-emerald font-semibold">+{{ run.records_inserted }}</td>
                    <td class="text-right font-mono text-blue font-semibold">~{{ run.records_updated }}</td>
                    <td class="text-right font-mono text-slate-400 font-semibold">{{ run.records_skipped }}</td>
                    <td>
                      <span class="font-mono text-xs text-amber">
                        {{ run.watermark_before ?? 0 }} → {{ run.watermark_after ?? 0 }}
                      </span>
                    </td>
                    <td class="text-slate-400 text-xs">{{ run.started_at | timeAgo }}</td>
                    <td>
                      <button
                        class="btn btn-outline btn-xs"
                        (click)="openRunModal(run)"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- Run Inspection Modal -->
      <div *ngIf="selectedRunForModal" class="modal-backdrop" (click)="closeRunModal()">
        <div class="modal-dialog" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div>
              <h3 class="modal-title font-mono text-sm">Run: {{ selectedRunForModal.run_id }}</h3>
              <p class="modal-subtitle text-xs text-slate-400">Execution Diagnostics & Telemetry Envelope</p>
            </div>
            <button class="modal-close-btn" (click)="closeRunModal()">&times;</button>
          </div>
          <div class="modal-body">
            <div class="grid grid-cols-2 gap-3 mb-4 text-xs">
              <div class="bg-slate-900 p-2.5 rounded border border-slate-800">
                <span class="text-slate-400 block mb-0.5">Execution Status:</span>
                <span class="font-bold uppercase" [ngClass]="selectedRunForModal.status === 'succeeded' ? 'text-emerald' : 'text-rose'">
                  {{ selectedRunForModal.status }}
                </span>
              </div>
              <div class="bg-slate-900 p-2.5 rounded border border-slate-800">
                <span class="text-slate-400 block mb-0.5">Watermark Progression:</span>
                <span class="font-mono text-amber font-bold">
                  {{ selectedRunForModal.watermark_before ?? 0 }} → {{ selectedRunForModal.watermark_after ?? 0 }}
                </span>
              </div>
            </div>
            <div class="mb-2 text-xs font-semibold text-slate-300">Run Payload JSON:</div>
            <app-json-viewer [data]="selectedRunForModal"></app-json-viewer>
          </div>
          <div class="modal-footer">
            <button class="btn btn-outline btn-sm" (click)="closeRunModal()">Close</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .gold-page {
      display: flex;
      flex-direction: column;
      gap: 20px;
      width: 100%;
      color: var(--text-secondary);
    }
    .gold-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: var(--radius-xs);
      background: linear-gradient(135deg, rgba(254, 243, 199, 0.8) 0%, rgba(253, 230, 138, 0.8) 100%);
      border: 1px solid rgba(245, 158, 11, 0.35);
      color: #b45309;
      letter-spacing: 0.05em;
    }
    .badge-status-active {
      font-size: 9.5px;
      font-weight: 700;
      padding: 2.5px 7px;
      border-radius: var(--radius-xs);
      background: var(--status-success-bg);
      border: 1px solid var(--status-success-border);
      color: var(--status-success-text);
    }
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 20px;
    }
    .page-title {
      font-size: 24px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 4px 0;
      letter-spacing: -0.025em;
    }
    .page-subtitle {
      font-size: 13px;
      color: var(--text-secondary);
      margin: 0;
    }
    .tab-nav-bar {
      display: inline-flex;
      background: var(--bg-subtle-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-md);
      padding: 4px;
      gap: 3px;
    }
    .tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 16px;
      border-radius: var(--radius-sm);
      font-size: 13px;
      font-weight: 500;
      color: var(--text-secondary);
      background: transparent;
      border: none;
      cursor: pointer;
      transition: all 0.16s ease;
    }
    .tab-btn:hover {
      background: var(--bg-hover);
      color: var(--accent-primary);
    }
    .tab-btn.active {
      background: var(--bg-surface);
      color: var(--accent-primary);
      font-weight: 600;
      box-shadow: var(--shadow-sm);
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
    }
    .kpi-card {
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      padding: 14px 18px;
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      position: relative;
    }
    .kpi-card:hover {
      border-color: var(--border-strong);
      box-shadow: var(--shadow-md);
      transform: translateY(-2px);
    }
    .kpi-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 6px;
    }
    .kpi-value {
      font-size: 26px;
      font-weight: 700;
      line-height: 1.1;
      margin-bottom: 4px;
      font-family: 'JetBrains Mono', monospace;
    }
    .kpi-subtext {
      font-size: 11.5px;
      color: var(--text-muted);
    }
    .text-emerald { color: #047857; }
    .text-cyan { color: #0284c7; }
    .text-blue { color: #2563eb; }
    .text-purple { color: #7c3aed; }
    .text-amber { color: #b45309; }
    .text-rose { color: #b91c1c; }

    .card {
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
      overflow: hidden;
    }
    .card-header {
      padding: 14px 18px;
      background: #FFFFFF;
      border-bottom: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    [data-theme='dark'] .card-header {
      background: rgba(17, 28, 51, 0.45);
    }
    .card-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--text-primary);
      margin: 0;
    }
    .supplier-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
    }
    @media (max-width: 1200px) {
      .supplier-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }
    @media (max-width: 640px) {
      .supplier-grid {
        grid-template-columns: 1fr;
      }
    }
    .supplier-card {
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-md);
      padding: 14px 16px;
      box-shadow: var(--shadow-xs);
      transition: all 0.18s ease;
    }
    .supplier-card:hover {
      border-color: var(--border-strong);
      transform: translateY(-1px);
      box-shadow: var(--shadow-sm);
    }
    .supplier-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .progress-bar-bg {
      width: 100%;
      height: 6px;
      background: var(--bg-subtle-glass);
      border-radius: 3px;
      overflow: hidden;
    }
    .progress-bar-fill {
      height: 100%;
      border-radius: 3px;
      transition: width 0.3s ease;
    }
    .trigger-grid {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 20px;
    }
    .trigger-box {
      background: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      padding: 18px;
      box-shadow: var(--shadow-xs);
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    .data-table th {
      background: var(--bg-subtle-glass);
      color: var(--text-secondary);
      font-weight: 600;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border-default);
      text-align: left;
    }
    .data-table td {
      padding: 11px 14px;
      border-bottom: 1px solid var(--border-subtle);
      color: var(--text-secondary);
    }
    .data-table tr:hover {
      background: var(--bg-hover);
    }
    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      font-size: 10.5px;
      font-weight: 500;
    }
    .badge-subtle {
      background: var(--bg-subtle-glass);
      color: var(--text-secondary);
    }
    .status-pill {
      display: inline-block;
      padding: 3px 8px;
      border-radius: var(--radius-full);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .pill-success {
      background: var(--status-success-bg);
      color: var(--status-success-text);
      border: 1px solid var(--status-success-border);
    }
    .pill-running {
      background: var(--status-info-bg);
      color: var(--status-info-text);
      border: 1px solid var(--status-info-border);
    }
    .pill-failed {
      background: var(--status-error-bg);
      color: var(--status-error-text);
      border: 1px solid var(--status-error-border);
    }
    .lineage-link {
      color: var(--accent-primary);
      text-decoration: none;
      font-size: 11.5px;
      font-weight: 500;
    }
    .lineage-link:hover {
      text-decoration: underline;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 7px 14px;
      border-radius: var(--radius-sm);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      border: 1px solid transparent;
      transition: all 0.16s ease;
    }
    .btn-primary {
      background: var(--accent-gradient);
      color: #ffffff;
      border: 1px solid rgba(2, 132, 199, 0.4);
      box-shadow: 0 2px 6px rgba(2, 132, 199, 0.3);
    }
    .btn-primary:hover:not(:disabled) {
      background: linear-gradient(135deg, #0369a1 0%, #1d4ed8 100%);
      transform: translateY(-1px);
    }
    .btn-primary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .btn-outline {
      background: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      border-color: var(--border-default);
      color: var(--text-secondary);
      box-shadow: var(--shadow-xs);
    }
    .btn-outline:hover:not(:disabled) {
      background: var(--bg-hover);
      border-color: var(--border-strong);
      color: var(--accent-primary);
      transform: translateY(-1px);
    }
    .btn-outline:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .btn-sm {
      padding: 5px 10px;
      font-size: 11.5px;
    }
    .btn-xs {
      padding: 2px 6px;
      font-size: 10.5px;
    }
    .form-control, .form-select {
      background: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      color: var(--text-primary);
      padding: 6px 10px;
      border-radius: var(--radius-sm);
      font-size: 12px;
      outline: none;
      transition: all 0.15s ease;
    }
    .form-control:focus, .form-select:focus {
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 3px var(--accent-ring);
    }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.4);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 500;
    }
    .modal-dialog {
      background: var(--bg-surface);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-xl);
      width: 600px;
      max-width: 90vw;
      max-height: 85vh;
      display: flex;
      flex-direction: column;
      box-shadow: var(--shadow-lg), var(--shadow-glass);
      overflow: hidden;
    }
    .modal-header {
      padding: 16px 20px;
      background: rgba(255, 255, 255, 0.45);
      border-bottom: 1px solid var(--border-subtle);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    [data-theme='dark'] .modal-header {
      background: rgba(17, 28, 51, 0.45);
    }
    .modal-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--text-primary);
      margin: 0;
    }
    .modal-close-btn {
      background: none;
      border: none;
      color: var(--text-muted);
      font-size: 20px;
      cursor: pointer;
      border-radius: var(--radius-xs);
      padding: 2px 6px;
      transition: all 0.15s ease;
    }
    .modal-close-btn:hover {
      color: var(--text-primary);
      background: var(--bg-hover);
    }
    .modal-body {
      padding: 20px;
      overflow-y: auto;
      flex: 1;
    }
    .modal-footer {
      padding: 14px 20px;
      background: var(--bg-subtle-glass);
      border-top: 1px solid var(--border-subtle);
      display: flex;
      justify-content: flex-end;
    }
  `],
})
export class GoldComponent implements OnInit, OnDestroy {
  private readonly goldService = inject(GoldService);
  private readonly sourceService = inject(SourceService);
  private readonly toastService = inject(ToastService);
  private readonly modeService = inject(ModeService);
  private readonly cdr = inject(ChangeDetectorRef);
  private modeSubscription?: Subscription;

  activeTab: 'analytics' | 'processing' = 'analytics';
  isProcessing = false;

  // Data collections
  inventoryItems: GoldInventoryItem[] = [];
  rawInventoryItems: GoldInventoryItem[] = [];
  supplierPerformance: GoldSupplierPerformance[] = [];
  salesSummaries: GoldSalesSummary[] = [];
  runs: GoldProcessingRun[] = [];
  watermarks: GoldWatermark[] = [];
  sources: DataSource[] = [];

  // Filter state
  skuSearch = '';
  warehouseFilter = '';
  selectedSourceId: number | null = null;
  selectedBatchId = '';
  lookbackWindow = 0;

  // Modal inspection
  selectedRunForModal: GoldProcessingRun | null = null;

  ngOnInit(): void {
    this.modeSubscription = this.modeService.mode$.subscribe(() => {
      this.loadAllData();
    });
  }

  ngOnDestroy(): void {
    this.modeSubscription?.unsubscribe();
  }

  setActiveTab(tab: 'analytics' | 'processing'): void {
    this.activeTab = tab;
    this.cdr.markForCheck();
  }

  loadAllData(): void {
    // 1. Load Sources for the trigger dropdown
    this.sourceService.getSources().subscribe({
      next: (sources) => {
        this.sources = sources;
        if (!this.selectedSourceId && sources.length > 0) {
          this.selectedSourceId = sources[0].id;
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.sources = [];
        this.cdr.markForCheck();
      },
    });

    // 2. Load Curated Inventory
    this.goldService.getInventory().subscribe({
      next: (resp) => {
        this.rawInventoryItems = resp.items || [];
        this.applyInventoryFilters();
        this.cdr.markForCheck();
      },
      error: () => {
        this.rawInventoryItems = [];
        this.inventoryItems = [];
        this.cdr.markForCheck();
      },
    });

    // 3. Load Supplier Performance
    this.goldService.getSupplierPerformance().subscribe({
      next: (resp) => {
        this.supplierPerformance = resp.items || [];
        this.cdr.markForCheck();
      },
      error: () => {
        this.supplierPerformance = [];
        this.cdr.markForCheck();
      },
    });

    // 4. Load Sales Analytics
    this.goldService.getSalesAnalytics().subscribe({
      next: (resp) => {
        this.salesSummaries = resp.items || [];
        this.cdr.markForCheck();
      },
      error: () => {
        this.salesSummaries = [];
        this.cdr.markForCheck();
      },
    });

    // 5. Load Watermarks
    this.goldService.getWatermarks().subscribe({
      next: (wms) => {
        this.watermarks = wms || [];
        this.cdr.markForCheck();
      },
      error: () => {
        this.watermarks = [];
        this.cdr.markForCheck();
      },
    });

    // 6. Load Run History
    this.goldService.getRuns().subscribe({
      next: (resp) => {
        this.runs = resp.runs || [];
        this.cdr.markForCheck();
      },
      error: () => {
        this.runs = [];
        this.cdr.markForCheck();
      },
    });
  }

  onInventoryFilterChange(): void {
    this.applyInventoryFilters();
  }

  private applyInventoryFilters(): void {
    let list = [...this.rawInventoryItems];
    if (this.skuSearch.trim()) {
      const q = this.skuSearch.toLowerCase().trim();
      list = list.filter((i) => i.sku.toLowerCase().includes(q));
    }
    if (this.warehouseFilter) {
      list = list.filter((i) => i.warehouse === this.warehouseFilter);
    }
    this.inventoryItems = list;
    this.cdr.markForCheck();
  }

  triggerSourceProcessing(): void {
    if (!this.selectedSourceId || this.isProcessing) return;
    this.isProcessing = true;
    this.cdr.markForCheck();

    this.goldService.processSource(this.selectedSourceId, this.lookbackWindow).subscribe({
      next: (run) => {
        this.isProcessing = false;
        this.toastService.success(
          `Incremental processing succeeded! Considered ${run.records_considered} records (+${run.records_inserted} inserted, ~${run.records_updated} updated).`
        );
        this.loadAllData();
      },
      error: (err) => {
        this.isProcessing = false;
        const msg = err?.error?.detail || 'Incremental processing failed.';
        this.toastService.error(msg);
        this.loadAllData();
      },
    });
  }

  triggerBatchProcessing(): void {
    if (!this.selectedBatchId.trim() || this.isProcessing) return;
    this.isProcessing = true;
    this.cdr.markForCheck();

    this.goldService.processBatch(this.selectedBatchId.trim()).subscribe({
      next: (run) => {
        this.isProcessing = false;
        this.toastService.success(
          `Batch curated successfully! Processed ${run.records_considered} records into Gold.`
        );
        this.selectedBatchId = '';
        this.loadAllData();
      },
      error: (err) => {
        this.isProcessing = false;
        const msg = err?.error?.detail || 'Batch processing failed.';
        this.toastService.error(msg);
        this.loadAllData();
      },
    });
  }

  openRunModal(run: GoldProcessingRun): void {
    this.selectedRunForModal = run;
    this.cdr.markForCheck();
  }

  closeRunModal(): void {
    this.selectedRunForModal = null;
    this.cdr.markForCheck();
  }

  getSourceName(sourceId: number): string {
    const found = this.sources.find((s) => s.id === sourceId);
    return found ? found.name : `Source #${sourceId}`;
  }

  get availableWarehouses(): string[] {
    const set = new Set<string>();
    for (const item of this.rawInventoryItems) {
      if (item.warehouse) set.add(item.warehouse);
    }
    return Array.from(set).sort();
  }

  get totalInventoryValue(): number {
    return this.rawInventoryItems.reduce((acc, i) => acc + (i.total_value || 0), 0);
  }

  get distinctSKUsCount(): number {
    const skus = new Set(this.rawInventoryItems.map((i) => i.sku));
    return skus.size;
  }

  get topSupplierPassRate(): number {
    if (this.supplierPerformance.length === 0) return 0;
    return Math.max(...this.supplierPerformance.map((s) => s.quality_pass_rate || 0));
  }

  get totalGoldRevenue(): number {
    return this.salesSummaries.reduce((acc, s) => acc + (s.total_revenue || 0), 0);
  }

  get totalUnitsSold(): number {
    return this.salesSummaries.reduce((acc, s) => acc + (s.total_quantity || 0), 0);
  }
}
