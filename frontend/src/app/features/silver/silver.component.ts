import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { QualityService } from '../../core/services/quality.service';
import { BatchService } from '../../core/services/batch.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import { SilverRecordRead } from '../../core/models/quality.model';
import { BatchRead } from '../../core/models/batch.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

@Component({
  selector: 'app-silver',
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
    <div class="silver-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Silver Standardized Records</h1>
          <p class="page-subtitle">
            Cleaned, schema-conforming records with full Bronze lineage tracking and normalized data types
          </p>
        </div>
        <div class="header-actions">
          <button
            *ngIf="selectedBatchId"
            class="btn btn-outline btn-sm"
            (click)="loadSilverRecords()"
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
        title="Select a Batch to View Silver Records"
        description="Silver records represent successfully validated, standardized rows from a processed batch."
        actionLabel="Go to Batch History"
        actionLink="/batches"
      ></app-empty-state>

      <!-- Database Offline Warning -->
      <div *ngIf="isDbOffline()" class="alert alert-warning mb-4">
        <div>
          <strong>Database Notice:</strong> Unable to connect to PostgreSQL. Silver standardized records cannot be queried until the database is reachable.
        </div>
      </div>

      <!-- Loading State -->
      <app-loading-spinner *ngIf="isLoading()" message="Querying Silver dataset..."></app-loading-spinner>

      <!-- Empty State for Selected Batch -->
      <app-empty-state
        *ngIf="selectedBatchId && !isLoading() && records().length === 0"
        title="No Silver Records Found"
        message="Either this batch has not undergone quality processing, or all rows were rejected during validation."
        actionLabel="Process Quality Now"
        (action)="goToQuality()"
      ></app-empty-state>

      <!-- Silver Records Table -->
      <div *ngIf="selectedBatchId && !isLoading() && records().length > 0" class="card overflow-hidden">
        <div class="card-header border-b p-4 flex justify-between items-center bg-subtle">
          <div class="flex items-center gap-3">
            <span class="text-xs font-semibold uppercase text-muted">Active Batch:</span>
            <span class="font-mono text-xs text-primary font-bold">{{ selectedBatchId }}</span>
          </div>
          <div class="flex gap-2">
            <a
              [routerLink]="['/bronze']"
              [queryParams]="{ batch: selectedBatchId }"
              class="btn btn-outline btn-xs"
            >
              &larr; Bronze View
            </a>
            <a
              [routerLink]="['/rejected']"
              [queryParams]="{ batch: selectedBatchId }"
              class="btn btn-outline btn-xs"
            >
              Rejected Records &rarr;
            </a>
          </div>
        </div>

        <!-- Representative Sample Dataset Banner / Live Notice -->
        <div class="sample-audit-notice" *ngIf="modeService.isDemo()">
          <span class="badge badge-success">VALIDATED SILVER AUDIT DATASET</span>
          <span class="text-xs text-muted">
            Displaying 7 curated conformed records representing the 465 valid Silver entities for Batch 4f9c1b72 (showing {{ displayedRecords.length }} rows on this page).
          </span>
        </div>
        <div class="sample-audit-notice" *ngIf="!modeService.isDemo()">
          <span class="badge badge-neutral">LIVE CURATION VIEW</span>
          <span class="text-xs text-muted">
            Displaying promoted Silver standardized entities from PostgreSQL (page {{ (currentSkip / pageSize) + 1 }}).
          </span>
        </div>

        <!-- Filter Bar -->
        <div class="filter-bar px-4 py-2 border-b flex items-center justify-between gap-4 bg-subtle">
          <div class="search-box flex-1">
            <input
              type="text"
              class="form-control form-control-xs"
              placeholder="Filter by Silver ID, Bronze ID, or cleaned data JSON..."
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
                <th style="width: 80px;">Silver ID</th>
                <th style="width: 80px;">Index</th>
                <th>Bronze Lineage ID</th>
                <th>Standardized Data Preview</th>
                <th>Validated At</th>
                <th style="text-align: right;">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of displayedRecords">
                <td class="font-mono text-xs font-bold text-muted">
                  #{{ r.id }}
                </td>
                <td class="font-mono text-xs font-bold">
                  #{{ r.record_index }}
                </td>
                <td class="font-mono text-xs text-primary">
                  Bronze Record #{{ r.bronze_record_id }}
                </td>
                <td>
                  <code class="data-preview">
                    {{ getPreviewSnippet(r.standardized_data) }}
                  </code>
                </td>
                <td class="text-xs text-muted">
                  {{ r.created_at | timeAgo }}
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
                      Inspect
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
              <h3 class="modal-title">Silver Standardized Record</h3>
              <p class="text-xs font-mono text-muted mb-0">
                Silver ID #{{ selectedRecord()?.id }} &bull; Bronze Record Ref #{{ selectedRecord()?.bronze_record_id }}
              </p>
            </div>
            <button class="modal-close" (click)="closeModal()">&times;</button>
          </div>
          <div class="modal-body">
            <div class="mb-4">
              <label class="form-label mb-2">Standardized & Cast JSON Data</label>
              <app-json-viewer [data]="selectedRecord()!.standardized_data"></app-json-viewer>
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
    .silver-page {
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
    .data-preview {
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
      background: rgba(16, 185, 129, 0.08);
      border-bottom: 1px solid rgba(16, 185, 129, 0.2);
    }
  `],
})
export class SilverComponent implements OnInit {
  private qualityService = inject(QualityService);
  private batchService = inject(BatchService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  readonly modeService = inject(ModeService);

  selectedBatchId = '';
  recentBatches = signal<BatchRead[]>([]);
  records = signal<SilverRecordRead[]>([]);
  isLoading = signal<boolean>(false);
  isDbOffline = signal<boolean>(false);

  currentSkip = 0;
  pageSize = 5;
  filterTerm = '';

  get displayedRecords(): SilverRecordRead[] {
    const list = this.records();
    if (!this.filterTerm.trim()) {
      return list;
    }
    const term = this.filterTerm.toLowerCase();
    return list.filter((r) =>
      r.id.toString().includes(term) ||
      r.record_index.toString().includes(term) ||
      r.bronze_record_id.toString().includes(term) ||
      JSON.stringify(r.standardized_data).toLowerCase().includes(term)
    );
  }

  get totalCount(): number {
    if (this.modeService.isDemo()) {
      return this.modeService.demoSilverRecords.length;
    }
    return this.records().length < this.pageSize
      ? this.currentSkip + this.records().length
      : this.currentSkip + this.pageSize + 1;
  }

  get hasMoreRecords(): boolean {
    if (this.modeService.isDemo()) {
      return this.currentSkip + this.pageSize < this.modeService.demoSilverRecords.length;
    }
    return this.records().length === this.pageSize;
  }

  // Inspect Modal
  showModal = signal<boolean>(false);
  selectedRecord = signal<SilverRecordRead | null>(null);

  private modeSub?: Subscription;

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      const b = params['batch'] || params['batchId'];
      if (b) {
        this.selectedBatchId = b;
        this.currentSkip = 0;
        this.loadSilverRecords();
        this.cdr.markForCheck();
      }
    });

    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadRecentBatches();
      if (this.modeService.isDemo()) {
        this.selectedBatchId = '4f9c1b72-a1e4-4d83-9b27-5c308e17001a';
        this.currentSkip = 0;
        this.loadSilverRecords();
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
          this.loadSilverRecords();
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
    this.loadSilverRecords();
  }

  onRecentSelect(event: Event): void {
    const select = event.target as HTMLSelectElement;
    if (select.value) {
      this.selectedBatchId = select.value;
      this.currentSkip = 0;
      this.loadSilverRecords();
      this.cdr.markForCheck();
    }
  }

  loadSilverRecords(): void {
    if (!this.selectedBatchId.trim()) return;
    this.isLoading.set(true);
    this.isDbOffline.set(false);
    this.cdr.markForCheck();

    this.qualityService
      .getSilverRecords(this.selectedBatchId.trim(), this.currentSkip, this.pageSize)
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
            this.toast.error('Failed to load Silver records: ' + (err.error?.detail || err.message));
          }
          this.records.set([]);
          this.isLoading.set(false);
          this.cdr.markForCheck();
        },
      });
  }

  onPageChange(newSkip: number): void {
    this.currentSkip = newSkip;
    this.loadSilverRecords();
  }

  getPreviewSnippet(data: Record<string, any>): string {
    try {
      const json = JSON.stringify(data);
      return json.length > 90 ? json.substring(0, 90) + '...' : json;
    } catch {
      return '[Object]';
    }
  }

  openRecordModal(record: SilverRecordRead): void {
    this.selectedRecord.set(record);
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
  }

  goToQuality(): void {
    this.router.navigate(['/data-quality'], { queryParams: { batch: this.selectedBatchId } });
  }

  copyRecordJson(): void {
    if (this.selectedRecord()) {
      navigator.clipboard.writeText(
        JSON.stringify(this.selectedRecord()!.standardized_data, null, 2)
      );
      this.toast.info('Standardized JSON copied to clipboard.');
    }
  }
}
