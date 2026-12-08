import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { BatchService } from '../../core/services/batch.service';
import { SourceService } from '../../core/services/source.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import { BatchRead, BatchDetailRead, BatchStatus } from '../../core/models/batch.model';
import { DataSource } from '../../core/models/source.model';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';
import { FormatBytesPipe } from '../../shared/pipes/format-bytes.pipe';
import { FormatDurationPipe } from '../../shared/pipes/format-duration.pipe';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

@Component({
  selector: 'app-batches',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    PaginationComponent,
    JsonViewerComponent,
    FormatBytesPipe,
    FormatDurationPipe,
    TimeAgoPipe,
  ],
  template: `
    <div class="batches-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Batch History</h1>
          <p class="page-subtitle">
            Audit trail of all data ingestion events, raw payload telemetry, and Medallion state
          </p>
        </div>
        <div class="header-actions">
          <button class="btn btn-outline btn-sm" (click)="loadBatches()">
            Refresh
          </button>
          <a routerLink="/ingestion" class="btn btn-primary btn-sm">
            + New Ingestion
          </a>
        </div>
      </div>

      <!-- Filters Toolbar -->
      <div class="toolbar card mb-4">
        <div class="toolbar-content">
          <div class="filter-item">
            <label class="filter-label">Filter by Status:</label>
            <select
              class="form-control form-control-sm"
              [(ngModel)]="selectedStatus"
              (change)="onFilterChange()"
            >
              <option value="all">All Statuses</option>
              <option value="succeeded">Succeeded</option>
              <option value="running">Running</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <div class="filter-item">
            <label class="filter-label">Filter by Source:</label>
            <select
              class="form-control form-control-sm"
              [(ngModel)]="selectedSourceId"
              (change)="onFilterChange()"
            >
              <option [ngValue]="null">All Sources</option>
              <option *ngFor="let s of sources()" [ngValue]="s.id">
                #{{ s.id }} - {{ s.name }}
              </option>
            </select>
          </div>

          <div class="filter-actions">
            <button
              *ngIf="selectedStatus !== 'all' || selectedSourceId !== null"
              class="btn btn-outline btn-xs"
              (click)="resetFilters()"
            >
              Reset Filters
            </button>
          </div>
        </div>
      </div>

      <!-- Representative Sample Notice in Demo Mode -->
      <div class="sample-audit-notice mb-4" *ngIf="modeService.isDemo()">
        <span class="badge badge-warning">REPRESENTATIVE SAMPLE DATA</span>
        <span class="text-xs text-muted">
          Displaying 5 deterministic demo batches representing multi-protocol ingestion and Medallion lifecycle states.
        </span>
      </div>

      <!-- Database Offline Warning -->
      <div *ngIf="isDbOffline()" class="alert alert-warning mb-4">
        <div>
          <strong>Database Notice:</strong> Unable to connect to PostgreSQL. Ingestion batches cannot be loaded or audited until the database is reachable.
        </div>
      </div>

      <!-- Loading State -->
      <app-loading-spinner *ngIf="isLoading()" message="Querying batch logs..."></app-loading-spinner>

      <!-- Empty State -->
      <app-empty-state
        *ngIf="!isLoading() && batches().length === 0"
        title="No Ingestion Batches Found"
        description="No ingestion batches match the selected criteria."
        actionLabel="Start Ingestion"
        actionLink="/ingestion"
      ></app-empty-state>

      <!-- Batches Table -->
      <div *ngIf="!isLoading() && batches().length > 0" class="card overflow-hidden">
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>Batch UUID</th>
                <th>Source</th>
                <th>Status</th>
                <th style="text-align: right;">Records Received</th>
                <th style="text-align: right;">Records Stored</th>
                <th style="text-align: right;">Payload Size</th>
                <th style="text-align: right;">Duration</th>
                <th>Started</th>
                <th style="text-align: right; min-width: 195px;">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let batch of batches()">
                <td>
                  <span
                    class="font-mono text-xs font-semibold text-primary cursor-pointer"
                    (click)="openDetailsModal(batch)"
                    title="Click for full metadata"
                  >
                    {{ batch.batch_id.slice(0, 8) }}...{{ batch.batch_id.slice(-4) }}
                  </span>
                </td>
                <td>
                  <span class="badge badge-neutral text-xs">
                    Source #{{ batch.source_id }}
                  </span>
                </td>
                <td>
                  <app-status-badge [status]="batch.status"></app-status-badge>
                </td>
                <td class="text-right font-mono text-xs font-semibold">{{ batch.records_received | number }}</td>
                <td class="text-right font-mono text-xs font-semibold text-success">{{ batch.records_stored | number }}</td>
                <td class="text-right font-mono text-xs text-muted">{{ batch.bytes_received | formatBytes }}</td>
                <td class="text-right font-mono text-xs text-muted">{{ computeDuration(batch) | formatDuration }}</td>
                <td class="text-xs text-muted">{{ batch.started_at | timeAgo }}</td>
                <td style="text-align: right; min-width: 195px;">
                  <div class="action-buttons">
                    <button
                      class="btn btn-outline btn-xs"
                      (click)="openDetailsModal(batch)"
                      title="Inspect Metadata"
                    >
                      Details
                    </button>
                    <a
                      [routerLink]="['/bronze']"
                      [queryParams]="{ batch: batch.batch_id }"
                      class="btn btn-outline btn-xs"
                      title="View Bronze Records"
                    >
                      Bronze
                    </a>
                    <a
                      *ngIf="batch.status === 'succeeded'"
                      [routerLink]="['/data-quality']"
                      [queryParams]="{ batch: batch.batch_id }"
                      class="btn btn-primary btn-xs"
                      title="Run Quality Check"
                    >
                      Validate
                    </a>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <app-pagination
          [skip]="currentSkip"
          [limit]="pageSize"
          [count]="batches().length"
          (skipChange)="onPageChange($event)"
        ></app-pagination>
      </div>

      <!-- Batch Detail Modal -->
      <div *ngIf="showModal() && selectedBatchDetail()" class="modal-backdrop">
        <div class="modal-dialog modal-lg">
          <div class="modal-header">
            <div>
              <h3 class="modal-title">Ingestion Batch Details</h3>
              <p class="text-xs font-mono text-muted mb-0">{{ selectedBatchDetail()?.batch_id }}</p>
            </div>
            <button class="modal-close" (click)="closeModal()">&times;</button>
          </div>
          <div class="modal-body">
            <!-- Key Metric Highlights -->
            <div class="grid grid-cols-4 gap-4 mb-4">
              <div class="stat-card p-3">
                <div class="stat-label">Status</div>
                <div class="mt-1">
                  <app-status-badge [status]="selectedBatchDetail()!.status"></app-status-badge>
                </div>
              </div>
              <div class="stat-card p-3">
                <div class="stat-label">Records Stored</div>
                <div class="stat-value text-success font-semibold">
                  {{ selectedBatchDetail()!.records_stored | number }}
                </div>
              </div>
              <div class="stat-card p-3">
                <div class="stat-label">Payload Size</div>
                <div class="stat-value font-semibold">
                  {{ selectedBatchDetail()!.bytes_received | formatBytes }}
                </div>
              </div>
              <div class="stat-card p-3">
                <div class="stat-label">Duration</div>
                <div class="stat-value font-semibold">
                  {{ computeDuration(selectedBatchDetail()!) | formatDuration }}
                </div>
              </div>
            </div>

            <!-- Error Banner if Failed -->
            <div *ngIf="selectedBatchDetail()!.error_message" class="alert alert-error mb-4">
              <div>
                <strong>Ingestion Failure Diagnostic:</strong>
                <pre class="mt-1 font-mono text-xs">{{ selectedBatchDetail()!.error_message }}</pre>
              </div>
            </div>

            <!-- Metadata JSON Viewer -->
            <div class="mb-4">
              <label class="form-label mb-2">Sanitized Audit Metadata & Transport Headers</label>
              <app-json-viewer [data]="selectedBatchDetail()!.metadata"></app-json-viewer>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-outline" (click)="copyBatchUuid()">Copy Batch UUID</button>
            <a
              [routerLink]="['/bronze']"
              [queryParams]="{ batch: selectedBatchDetail()!.batch_id }"
              class="btn btn-outline"
              (click)="closeModal()"
            >
              Browse Bronze Records
            </a>
            <a
              *ngIf="selectedBatchDetail()!.status === 'succeeded'"
              [routerLink]="['/data-quality']"
              [queryParams]="{ batch: selectedBatchDetail()!.batch_id }"
              class="btn btn-primary"
              (click)="closeModal()"
            >
              Execute Quality Pipeline
            </a>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .batches-page {
      display: flex;
      flex-direction: column;
    }
    .toolbar-content {
      display: flex;
      align-items: center;
      gap: 20px;
      padding: 12px 16px;
      flex-wrap: wrap;
    }
    .filter-item {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .filter-label {
      font-size: 0.8125rem;
      font-weight: 500;
      color: var(--text-secondary);
      white-space: nowrap;
    }
    .action-buttons {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      min-width: 190px;
      flex-shrink: 0;
    }
    .cursor-pointer {
      cursor: pointer;
    }
    .cursor-pointer:hover {
      text-decoration: underline;
    }
  `],
})
export class BatchesComponent implements OnInit, OnDestroy {
  private batchService = inject(BatchService);
  private sourceService = inject(SourceService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  readonly modeService = inject(ModeService);

  private modeSub?: Subscription;

  batches = signal<BatchRead[]>([]);
  sources = signal<DataSource[]>([]);
  isLoading = signal<boolean>(true);
  isDbOffline = signal<boolean>(false);

  // Filters & Pagination
  selectedStatus: string = 'all';
  selectedSourceId: number | null = null;
  currentSkip = 0;
  pageSize = 20;

  // Detail Modal
  showModal = signal<boolean>(false);
  selectedBatchDetail = signal<BatchDetailRead | null>(null);

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      if (params['sourceId']) {
        this.selectedSourceId = Number(params['sourceId']);
      }
    });

    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadSources();
      this.loadBatches();
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadSources(): void {
    this.sourceService.getSources(0, 100).subscribe({
      next: (sources) => this.sources.set(sources),
      error: () => {},
    });
  }

  loadBatches(): void {
    this.isLoading.set(true);
    this.isDbOffline.set(false);
    if (!this.modeService.isDemo()) {
      this.batches.set([]);
    }
    const statusParam =
      this.selectedStatus !== 'all' ? (this.selectedStatus as BatchStatus) : undefined;
    const sourceParam = this.selectedSourceId !== null ? this.selectedSourceId : undefined;

    this.batchService.getBatches(this.currentSkip, this.pageSize, sourceParam, statusParam).subscribe({
      next: (data) => {
        this.batches.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        if (err.status === 503 || err.status === 500) {
          this.isDbOffline.set(true);
        } else {
          this.toast.error('Failed to load batches: ' + (err.error?.detail || err.message));
        }
        this.isLoading.set(false);
      },
    });
  }

  onFilterChange(): void {
    this.currentSkip = 0;
    this.loadBatches();
  }

  resetFilters(): void {
    this.selectedStatus = 'all';
    this.selectedSourceId = null;
    this.currentSkip = 0;
    this.loadBatches();
  }

  onPageChange(newSkip: number): void {
    this.currentSkip = newSkip;
    this.loadBatches();
  }

  openDetailsModal(batch: BatchRead): void {
    this.batchService.getBatch(batch.batch_id).subscribe({
      next: (detail) => {
        this.selectedBatchDetail.set(detail);
        this.showModal.set(true);
      },
      error: (err) => {
        this.toast.error('Failed to load batch details: ' + (err.error?.detail || err.message));
      },
    });
  }

  closeModal(): void {
    this.showModal.set(false);
  }

  copyBatchUuid(): void {
    if (this.selectedBatchDetail()) {
      navigator.clipboard.writeText(this.selectedBatchDetail()!.batch_id);
      this.toast.info('Batch UUID copied to clipboard.');
    }
  }

  computeDuration(batch: BatchRead): number | undefined {
    if (!batch.completed_at || !batch.started_at) return undefined;
    const start = new Date(batch.started_at).getTime();
    const end = new Date(batch.completed_at).getTime();
    return Math.max(0, end - start);
  }
}
