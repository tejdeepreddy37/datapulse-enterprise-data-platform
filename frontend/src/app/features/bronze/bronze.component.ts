import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { BatchService } from '../../core/services/batch.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import { BronzeRecordRead, BatchRead } from '../../core/models/batch.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

@Component({
  selector: 'app-bronze',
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
    <div class="bronze-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Bronze Raw Data Explorer</h1>
          <p class="page-subtitle">
            Inspect raw, immutable JSON records preserved with original source data types and schema fidelity
          </p>
        </div>
        <div class="header-actions">
          <button
            *ngIf="selectedBatchId"
            class="btn btn-outline btn-sm"
            (click)="loadRecords()"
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
                placeholder="Paste or enter 36-character batch UUID..."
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
            <label class="filter-label">Quick Select Recent Batch:</label>
            <select
              class="form-control form-control-sm font-mono text-xs"
              (change)="onRecentSelect($event)"
            >
              <option value="">-- Choose from Recent Batches --</option>
              <option *ngFor="let b of recentBatches()" [value]="b.batch_id" [selected]="b.batch_id === selectedBatchId">
                Batch {{ b.batch_id.slice(0, 8) }}... ({{ b.records_stored }} records) - {{ b.status }}
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Initial Prompt if no batch selected -->
      <app-empty-state
        *ngIf="!selectedBatchId && !isLoading()"
        title="Select an Ingestion Batch"
        description="Choose a recent batch or paste a batch UUID above to explore its raw Bronze records."
        actionLabel="Go to Batch History"
        actionLink="/batches"
      ></app-empty-state>

      <!-- Database Offline Warning -->
      <div *ngIf="isDbOffline()" class="alert alert-warning mb-4">
        <div>
          <strong>Database Notice:</strong> Unable to connect to PostgreSQL. Bronze raw records cannot be retrieved until the database is reachable.
        </div>
      </div>

      <!-- Loading State -->
      <app-loading-spinner *ngIf="isLoading()" message="Querying Bronze table partition..."></app-loading-spinner>

      <!-- Empty records state for selected batch -->
      <app-empty-state
        *ngIf="selectedBatchId && !isLoading() && records().length === 0"
        title="No Bronze Records Found"
        description="This batch contains 0 raw stored records, or has not completed ingestion."
        actionLabel="View Batch Details"
        actionLink="/batches"
      ></app-empty-state>

      <!-- Records Table -->
      <div *ngIf="selectedBatchId && !isLoading() && records().length > 0" class="card overflow-hidden">
        <div class="card-header border-b p-4 flex justify-between items-center bg-subtle">
          <div class="flex items-center gap-3">
            <span class="text-xs font-semibold uppercase text-muted">Active Batch:</span>
            <span class="font-mono text-xs text-primary font-bold">{{ selectedBatchId }}</span>
          </div>
          <div>
            <a
              [routerLink]="['/data-quality']"
              [queryParams]="{ batch: selectedBatchId }"
              class="btn btn-primary btn-xs"
            >
              Process Quality Check &rarr;
            </a>
          </div>
        </div>

        <!-- Representative Sample Dataset Banner / Live Status -->
        <div class="sample-audit-notice" *ngIf="modeService.isDemo()">
          <span class="badge badge-warning">REPRESENTATIVE SAMPLE AUDIT DATASET</span>
          <span class="text-xs text-muted">
            Displaying 12 curated audit records representing the 500 raw stored batch payloads (showing {{ displayedRecords.length }} sample rows on this page).
          </span>
        </div>
        <div class="sample-audit-notice" *ngIf="!modeService.isDemo()">
          <span class="badge badge-neutral">LIVE PERSISTENCE VIEW</span>
          <span class="text-xs text-muted">
            Displaying raw batch payloads from PostgreSQL Bronze partition (page {{ (currentSkip / pageSize) + 1 }}).
          </span>
        </div>

        <!-- Filter Bar -->
        <div class="filter-bar px-4 py-2 border-b flex items-center justify-between gap-4 bg-subtle">
          <div class="search-box flex-1">
            <input
              type="text"
              class="form-control form-control-xs"
              placeholder="Filter by ID, index, or payload JSON text..."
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
                <th style="width: 80px;">ID</th>
                <th style="width: 80px;">Index</th>
                <th>Raw Payload Preview</th>
                <th>Ingested Timestamp</th>
                <th style="text-align: right;">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of displayedRecords">
                <td class="font-mono text-xs text-muted">
                  #{{ r.id }}
                </td>
                <td class="font-mono text-xs font-bold text-muted">
                  #{{ r.record_index }}
                </td>
                <td>
                  <code class="raw-data-preview">
                    {{ getPreviewSnippet(r.raw_data) }}
                  </code>
                </td>
                <td class="text-xs text-muted">
                  {{ r.ingested_at | timeAgo }}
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
                      Inspect JSON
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

      <!-- Inspect Record Modal -->
      <div *ngIf="showModal() && selectedRecord()" class="modal-backdrop">
        <div class="modal-dialog modal-lg">
          <div class="modal-header">
            <div>
              <h3 class="modal-title">Bronze Record Inspection</h3>
              <p class="text-xs font-mono text-muted mb-0">
                Record ID #{{ selectedRecord()?.id }} &bull; Index: #{{ selectedRecord()?.record_index }}
              </p>
            </div>
            <button class="modal-close" (click)="closeModal()">&times;</button>
          </div>
          <div class="modal-body">
            <div class="mb-4">
              <label class="form-label mb-2">Raw JSON Data (Exact Ingested State)</label>
              <app-json-viewer [data]="selectedRecord()!.raw_data"></app-json-viewer>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-outline" (click)="copyRecordJson()">Copy JSON</button>
            <button class="btn btn-primary" (click)="closeModal()">Close</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .bronze-page {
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
    .raw-data-preview {
      display: inline-block;
      max-width: 480px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 0.75rem;
      background: var(--bg-subtle-glass);
      border: 1px solid var(--border-default);
      padding: 3px 8px;
      border-radius: var(--radius-xs);
    }
    .bg-subtle {
      background-color: var(--bg-app);
    }
    .sample-audit-notice {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      background: rgba(245, 158, 11, 0.08);
      border-bottom: 1px solid rgba(245, 158, 11, 0.2);
    }
  `],
})
export class BronzeComponent implements OnInit {
  private batchService = inject(BatchService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  readonly modeService = inject(ModeService);

  selectedBatchId = '';
  recentBatches = signal<BatchRead[]>([]);
  records = signal<BronzeRecordRead[]>([]);
  isLoading = signal<boolean>(false);
  isDbOffline = signal<boolean>(false);

  currentSkip = 0;
  pageSize = 5;
  filterTerm = '';

  get displayedRecords(): BronzeRecordRead[] {
    const list = this.records();
    if (!this.filterTerm.trim()) {
      return list;
    }
    const term = this.filterTerm.toLowerCase();
    return list.filter((r) =>
      r.id.toString().includes(term) ||
      r.record_index.toString().includes(term) ||
      JSON.stringify(r.raw_data).toLowerCase().includes(term)
    );
  }

  get totalCount(): number {
    if (this.modeService.isDemo()) {
      return this.modeService.demoBronzeRecords.length;
    }
    return this.records().length < this.pageSize
      ? this.currentSkip + this.records().length
      : this.currentSkip + this.pageSize + 1;
  }

  get hasMoreRecords(): boolean {
    if (this.modeService.isDemo()) {
      return this.currentSkip + this.pageSize < this.modeService.demoBronzeRecords.length;
    }
    return this.records().length === this.pageSize;
  }

  // Inspect Modal
  showModal = signal<boolean>(false);
  selectedRecord = signal<BronzeRecordRead | null>(null);

  private modeSub?: Subscription;

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      const b = params['batch'] || params['batchId'];
      if (b) {
        this.selectedBatchId = b;
        this.currentSkip = 0;
        this.loadRecords();
        this.cdr.markForCheck();
      }
    });

    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadRecentBatches();
      if (this.modeService.isDemo()) {
        this.selectedBatchId = '4f9c1b72-a1e4-4d83-9b27-5c308e17001a';
        this.currentSkip = 0;
        this.loadRecords();
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadRecentBatches(): void {
    this.batchService.getBatches(0, 15).subscribe({
      next: (data) => {
        this.recentBatches.set(data);
        if (!this.selectedBatchId && data.length > 0) {
          this.selectedBatchId = data[0].batch_id;
          this.currentSkip = 0;
          this.loadRecords();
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
    this.loadRecords();
  }

  onRecentSelect(event: Event): void {
    const select = event.target as HTMLSelectElement;
    if (select.value) {
      this.selectedBatchId = select.value;
      this.currentSkip = 0;
      this.loadRecords();
      this.cdr.markForCheck();
    }
  }

  loadRecords(): void {
    if (!this.selectedBatchId.trim()) return;
    this.isLoading.set(true);
    this.isDbOffline.set(false);
    this.cdr.markForCheck();

    this.batchService
      .getBronzeRecords(this.selectedBatchId.trim(), this.currentSkip, this.pageSize)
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
            this.toast.error('Failed to load Bronze records: ' + (err.error?.detail || err.message));
          }
          this.records.set([]);
          this.isLoading.set(false);
          this.cdr.markForCheck();
        },
      });
  }

  onPageChange(newSkip: number): void {
    this.currentSkip = newSkip;
    this.loadRecords();
  }

  getPreviewSnippet(data: Record<string, any>): string {
    try {
      const json = JSON.stringify(data);
      return json.length > 90 ? json.substring(0, 90) + '...' : json;
    } catch {
      return '[Object]';
    }
  }

  openRecordModal(record: BronzeRecordRead): void {
    this.selectedRecord.set(record);
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
  }

  copyRecordJson(): void {
    if (this.selectedRecord()) {
      navigator.clipboard.writeText(JSON.stringify(this.selectedRecord()!.raw_data, null, 2));
      this.toast.info('Record JSON copied to clipboard.');
    }
  }
}
