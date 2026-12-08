import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { QualityService } from '../../core/services/quality.service';
import { BatchService } from '../../core/services/batch.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import { RejectedRecordRead, RejectionReason } from '../../core/models/quality.model';
import { BatchRead } from '../../core/models/batch.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

@Component({
  selector: 'app-rejected',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    PaginationComponent,
    JsonViewerComponent,
    TimeAgoPipe,
  ],
  template: `
    <div class="rejected-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Rejected Records & Diagnostics</h1>
          <p class="page-subtitle">
            Quarantined rows with violation error codes, original faulty values, and lineage tracing
          </p>
        </div>
        <div class="header-actions">
          <button
            *ngIf="selectedBatchId"
            class="btn btn-outline btn-sm"
            (click)="loadRejectedRecords()"
          >
            Refresh Records
          </button>
        </div>
      </div>

      <!-- Batch Selection Toolbar -->
      <div class="toolbar card mb-4">
        <div class="toolbar-content">
          <div class="batch-selector-box">
            <label class="filter-label">Batch UUID:</label>
            <div class="input-with-button">
              <input
                type="text"
                class="form-control form-control-sm font-mono text-xs"
                placeholder="Enter 36-character batch UUID..."
                [(ngModel)]="selectedBatchId"
                (keyup.enter)="onBatchSearch()"
              />
              <button
                class="btn btn-primary btn-sm"
                [disabled]="!selectedBatchId.trim()"
                (click)="onBatchSearch()"
              >
                Load
              </button>
            </div>
          </div>

          <div class="recent-selector" *ngIf="recentBatches().length > 0">
            <label class="filter-label">Quick Select Batch:</label>
            <select
              class="form-control form-control-sm font-mono text-xs"
              (change)="onRecentSelect($event)"
            >
              <option value="">-- Choose Batch --</option>
              <option *ngFor="let b of recentBatches()" [value]="b.batch_id" [selected]="b.batch_id === selectedBatchId">
                Batch {{ b.batch_id.slice(0, 8) }}... ({{ b.records_stored }} Bronze records)
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Initial Prompt -->
      <app-empty-state
        *ngIf="!selectedBatchId && !isLoading()"
        title="Select a Batch to View Rejected Records"
        description="Review records that failed schema validation rules, boundary constraints, or type parsing."
        actionLabel="Go to Batch History"
        actionLink="/batches"
      ></app-empty-state>

      <!-- Database Offline Warning -->
      <div *ngIf="isDbOffline()" class="alert alert-warning mb-4">
        <div>
          <strong>Database Notice:</strong> Unable to connect to PostgreSQL. Quarantined rejected records cannot be queried until the database is reachable.
        </div>
      </div>

      <!-- Loading State -->
      <app-loading-spinner *ngIf="isLoading()" message="Querying Rejected quarantine table..."></app-loading-spinner>

      <!-- Empty State for Selected Batch (Audit Conformance Success) -->
      <div
        *ngIf="selectedBatchId && !isLoading() && records().length === 0"
        class="card p-8 text-center zero-quarantine-card"
      >
        <div class="zero-icon-wrapper mb-3">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            <polyline points="9 12 11 14 15 10"></polyline>
          </svg>
        </div>
        <div class="zero-badge-row mb-2">
          <span class="badge badge-success font-mono">100.0% CONFORMANCE</span>
          <span class="badge badge-subtle font-mono">0 VIOLATIONS</span>
        </div>
        <h3 class="text-base font-bold text-primary mb-1">Audit-Verified: Zero Quarantined Records</h3>
        <p class="text-xs text-secondary mb-4 max-w-lg mx-auto" style="line-height: 1.5;">
          All examined records in Batch <strong class="font-mono text-primary">{{ selectedBatchId }}</strong> satisfied schema definitions, boundary constraints, and type validations. Zero anomalies were diverted to quarantine storage.
        </p>

        <div class="conformance-stats-strip mb-4">
          <div class="stat-pill">
            <span class="stat-k">BATCH TARGET</span>
            <span class="stat-v font-mono">{{ selectedBatchId.slice(0, 8) }}...</span>
          </div>
          <div class="stat-pill">
            <span class="stat-k">STORAGE GATE</span>
            <span class="stat-v text-success font-semibold">ALL PROMOTED</span>
          </div>
          <div class="stat-pill">
            <span class="stat-k">QUARANTINE ROW COUNT</span>
            <span class="stat-v font-mono font-bold">0</span>
          </div>
        </div>

        <div class="flex justify-center gap-3">
          <a
            [routerLink]="['/silver']"
            [queryParams]="{ batch: selectedBatchId }"
            class="btn btn-primary btn-sm"
          >
            Explore Valid Silver Records &rarr;
          </a>
          <a
            [routerLink]="['/data-quality']"
            [queryParams]="{ batch: selectedBatchId }"
            class="btn btn-outline btn-sm"
          >
            Review Quality Engine Run
          </a>
          <a
            [routerLink]="['/lineage']"
            [queryParams]="{ batch: selectedBatchId }"
            class="btn btn-outline btn-sm"
          >
            Trace Lineage DAG
          </a>
        </div>
      </div>

      <!-- Rejected Records Table -->
      <div *ngIf="selectedBatchId && !isLoading() && records().length > 0" class="card overflow-hidden">
        <div class="card-header border-b p-4 flex justify-between items-center bg-subtle">
          <div class="flex items-center gap-3">
            <span class="text-xs font-semibold uppercase text-muted">Active Batch:</span>
            <span class="font-mono text-xs text-primary font-bold">{{ selectedBatchId }}</span>
          </div>
          <div class="flex gap-2">
            <a
              [routerLink]="['/silver']"
              [queryParams]="{ batch: selectedBatchId }"
              class="btn btn-outline btn-xs"
            >
              &larr; Valid Silver Records
            </a>
            <a
              [routerLink]="['/data-quality']"
              [queryParams]="{ batch: selectedBatchId }"
              class="btn btn-primary btn-xs"
            >
              Quality Engine &rarr;
            </a>
          </div>
        </div>

        <!-- Representative Sample Dataset Banner / Live Notice -->
        <div class="sample-audit-notice" *ngIf="modeService.isDemo()">
          <span class="badge badge-danger">QUARANTINED AUDIT DATASET</span>
          <span class="text-xs text-muted">
            Displaying 5 curated quarantined records representing the 35 rejected entities for Batch 4f9c1b72 (showing {{ displayedRecords.length }} rows with full violation metadata).
          </span>
        </div>
        <div class="sample-audit-notice" *ngIf="!modeService.isDemo()">
          <span class="badge badge-neutral">LIVE QUARANTINE VIEW</span>
          <span class="text-xs text-muted">
            Displaying isolated rejected records and failure reasons from PostgreSQL (page {{ (currentSkip / pageSize) + 1 }}).
          </span>
        </div>

        <!-- Filter Bar -->
        <div class="filter-bar px-4 py-2 border-b flex items-center justify-between gap-4 bg-subtle">
          <div class="search-box flex-1">
            <input
              type="text"
              class="form-control form-control-xs"
              placeholder="Filter by reject ID, error code, field, or raw data text..."
              [(ngModel)]="filterTerm"
            />
          </div>
          <div class="record-count text-xs text-muted font-mono">
            Showing {{ displayedRecords.length }} of {{ records().length }} loaded rows
          </div>
        </div>

        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 80px;">Reject ID</th>
                <th style="width: 80px;">Index</th>
                <th>Bronze Lineage ID</th>
                <th>Failure Reasons</th>
                <th>Quarantined Timestamp</th>
                <th style="text-align: right;">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of displayedRecords">
                <td class="font-mono text-xs font-bold text-danger">
                  #{{ r.id }}
                </td>
                <td class="font-mono text-xs font-bold">
                  #{{ r.record_index }}
                </td>
                <td class="font-mono text-xs text-primary">
                  Bronze Record #{{ r.bronze_record_id }}
                </td>
                <td>
                  <div class="reasons-pill-list">
                    <span
                      *ngFor="let reason of r.rejection_reasons"
                      class="badge badge-danger text-xs font-mono"
                      [title]="reason.message"
                    >
                      {{ reason.field }}: {{ reason.error_code }}
                    </span>
                  </div>
                </td>
                <td class="text-xs text-muted">
                  {{ r.rejected_at | timeAgo }}
                </td>
                <td style="text-align: right;" class="action-cell">
                  <div class="flex justify-end gap-1">
                    <a
                      [routerLink]="['/lineage']"
                      [queryParams]="{ batch: selectedBatchId, record: r.record_index }"
                      class="btn btn-outline btn-xs"
                      title="Inspect record lineage DAG"
                    >
                      Lineage &rarr;
                    </a>
                    <button
                      class="btn btn-outline btn-xs"
                      (click)="openRecordModal(r)"
                    >
                      Diagnose
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <app-pagination
          [skip]="currentSkip"
          [limit]="pageSize"
          [count]="records().length"
          [total]="totalCount"
          [hasMore]="hasMoreRecords"
          (skipChange)="onPageChange($event)"
        ></app-pagination>
      </div>

      <!-- Rejection Diagnostics Modal -->
      <div *ngIf="showModal() && selectedRecord()" class="modal-backdrop">
        <div class="modal-dialog modal-lg">
          <div class="modal-header">
            <div>
              <h3 class="modal-title">Quarantined Record Diagnostics</h3>
              <p class="text-xs font-mono text-muted mb-0">
                Reject ID #{{ selectedRecord()?.id }} &bull; Bronze Record Ref #{{ selectedRecord()?.bronze_record_id }}
              </p>
            </div>
            <button class="modal-close" (click)="closeModal()">&times;</button>
          </div>
          <div class="modal-body">
            <!-- Structured Rejection Reasons Table -->
            <div class="mb-4">
              <label class="form-label mb-2">Constraint Violations</label>
              <table class="data-table mb-2">
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Error Code</th>
                    <th>Error Message</th>
                    <th>Original Rejected Value</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let reason of selectedRecord()!.rejection_reasons">
                    <td class="font-mono text-xs font-bold text-primary">{{ reason.field }}</td>
                    <td>
                      <span class="badge badge-danger">{{ reason.error_code }}</span>
                    </td>
                    <td class="text-xs">{{ reason.message }}</td>
                    <td>
                      <code class="font-mono text-xs text-danger">
                        {{ formatOriginalValue(reason.original_value) }}
                      </code>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Full Diagnostics Object View -->
            <div class="mb-4">
              <label class="form-label mb-2">Quarantine Audit Envelope</label>
              <app-json-viewer [data]="selectedRecord()"></app-json-viewer>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-outline" (click)="copyDiagnosticsJson()">Copy Full Diagnostics</button>
            <button class="btn btn-primary" (click)="closeModal()">Close</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .rejected-page {
      display: flex;
      flex-direction: column;
    }
    .toolbar-content {
      display: flex;
      align-items: center;
      gap: 24px;
      padding: 12px 16px;
      flex-wrap: wrap;
    }
    .batch-selector-box {
      flex: 1;
      max-width: 520px;
    }
    .recent-selector {
      flex: 1;
      max-width: 380px;
    }
    .input-with-button {
      display: flex;
      gap: 8px;
    }
    .reasons-pill-list {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .bg-subtle {
      background-color: var(--bg-app);
    }
    .sample-audit-notice {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      background: rgba(239, 68, 68, 0.08);
      border-bottom: 1px solid rgba(239, 68, 68, 0.2);
    }
    .zero-quarantine-card {
      border: 1px solid var(--border-default);
      background: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-sm);
    }
    .zero-icon-wrapper {
      width: 68px;
      height: 68px;
      border-radius: 50%;
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(16, 185, 129, 0.32);
      color: #059669;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 16px rgba(16, 185, 129, 0.15);
    }
    .zero-badge-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
    .conformance-stats-strip {
      display: flex;
      justify-content: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .stat-pill {
      background: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      padding: 8px 14px;
      border-radius: var(--radius-sm);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      min-width: 140px;
      box-shadow: var(--shadow-xs);
    }
    .stat-k {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .stat-v {
      font-size: 12px;
      color: var(--text-primary);
    }
  `],
})
export class RejectedComponent implements OnInit {
  private qualityService = inject(QualityService);
  private batchService = inject(BatchService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  readonly modeService = inject(ModeService);

  selectedBatchId = '';
  recentBatches = signal<BatchRead[]>([]);
  records = signal<RejectedRecordRead[]>([]);
  isLoading = signal<boolean>(false);
  isDbOffline = signal<boolean>(false);

  currentSkip = 0;
  pageSize = 5;
  filterTerm = '';

  get displayedRecords(): RejectedRecordRead[] {
    const list = this.records();
    if (!this.filterTerm.trim()) {
      return list;
    }
    const term = this.filterTerm.toLowerCase();
    return list.filter((r) =>
      r.id.toString().includes(term) ||
      r.record_index.toString().includes(term) ||
      r.bronze_record_id.toString().includes(term) ||
      r.rejection_reasons.some(
        (reason) =>
          reason.field.toLowerCase().includes(term) ||
          reason.error_code.toLowerCase().includes(term) ||
          reason.message.toLowerCase().includes(term) ||
          String(reason.original_value).toLowerCase().includes(term)
      )
    );
  }

  get totalCount(): number {
    if (this.modeService.isDemo()) {
      return this.modeService.demoRejectedRecords.length;
    }
    return this.records().length < this.pageSize
      ? this.currentSkip + this.records().length
      : this.currentSkip + this.pageSize + 1;
  }

  get hasMoreRecords(): boolean {
    if (this.modeService.isDemo()) {
      return this.currentSkip + this.pageSize < this.modeService.demoRejectedRecords.length;
    }
    return this.records().length === this.pageSize;
  }

  // Inspect Modal
  showModal = signal<boolean>(false);
  selectedRecord = signal<RejectedRecordRead | null>(null);

  private modeSub?: Subscription;

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      const b = params['batch'] || params['batchId'];
      if (b) {
        this.selectedBatchId = b;
        this.currentSkip = 0;
        this.loadRejectedRecords();
        this.cdr.markForCheck();
      }
    });

    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadRecentBatches();
      if (this.modeService.isDemo()) {
        this.selectedBatchId = '4f9c1b72-a1e4-4d83-9b27-5c308e17001a';
        this.currentSkip = 0;
        this.loadRejectedRecords();
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadRecentBatches(): void {
    this.batchService.getBatches(0, 15, undefined, 'succeeded').subscribe({
      next: (data) => {
        this.recentBatches.set(data);
        if (!this.selectedBatchId && data.length > 0) {
          this.selectedBatchId = data[0].batch_id;
          this.currentSkip = 0;
          this.loadRejectedRecords();
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.cdr.markForCheck();
      },
    });
  }

  onBatchSearch(): void {
    if (!this.selectedBatchId.trim()) return;
    this.currentSkip = 0;
    this.loadRejectedRecords();
  }

  onRecentSelect(event: Event): void {
    const select = event.target as HTMLSelectElement;
    if (select.value) {
      this.selectedBatchId = select.value;
      this.currentSkip = 0;
      this.loadRejectedRecords();
      this.cdr.markForCheck();
    }
  }

  loadRejectedRecords(): void {
    if (!this.selectedBatchId.trim()) return;
    this.isLoading.set(true);
    this.isDbOffline.set(false);
    this.cdr.markForCheck();

    this.qualityService
      .getRejectedRecords(this.selectedBatchId.trim(), this.currentSkip, this.pageSize)
      .subscribe({
        next: (data) => {
          this.records.set(data);
          this.isLoading.set(false);
          this.cdr.markForCheck();
        },
        error: (err) => {
          if (err.status === 503 || err.status === 500) {
            this.isDbOffline.set(true);
          } else {
            this.toast.error('Failed to load Rejected records: ' + (err.error?.detail || err.message));
          }
          this.records.set([]);
          this.isLoading.set(false);
          this.cdr.markForCheck();
        },
      });
  }

  onPageChange(newSkip: number): void {
    this.currentSkip = newSkip;
    this.loadRejectedRecords();
  }

  formatOriginalValue(val: any): string {
    if (val === null || val === undefined) return '<null>';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }

  openRecordModal(record: RejectedRecordRead): void {
    this.selectedRecord.set(record);
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
  }

  copyDiagnosticsJson(): void {
    if (this.selectedRecord()) {
      navigator.clipboard.writeText(JSON.stringify(this.selectedRecord(), null, 2));
      this.toast.info('Full diagnostics JSON copied to clipboard.');
    }
  }
}
