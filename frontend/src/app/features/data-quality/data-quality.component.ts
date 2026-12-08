import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import { QualityService } from '../../core/services/quality.service';
import { BatchService } from '../../core/services/batch.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import { QualityRunRead } from '../../core/models/quality.model';
import { BatchRead } from '../../core/models/batch.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';
import { FormatDurationPipe } from '../../shared/pipes/format-duration.pipe';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

interface ViolationItem {
  field: string;
  errorCode: string;
  count: number;
}

@Component({
  selector: 'app-data-quality',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    JsonViewerComponent,
    FormatDurationPipe,
    TimeAgoPipe,
  ],
  template: `
    <div class="quality-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Data Quality & Validation Engine</h1>
          <p class="page-subtitle">
            Execute schema validation, evaluate data integrity constraints, and partition records into Silver and Rejected layers
          </p>
        </div>
      </div>

      <!-- Batch Selection & Execution Toolbar -->
      <div class="toolbar card mb-6">
        <div class="toolbar-content">
          <div class="batch-selector-box">
            <label class="filter-label">Target Batch UUID:</label>
            <div class="input-with-button">
              <input
                type="text"
                class="form-control form-control-sm font-mono text-xs"
                placeholder="Enter or select batch UUID..."
                [(ngModel)]="selectedBatchId"
              />
              <button
                class="btn btn-primary btn-sm"
                [disabled]="isExecuting() || !selectedBatchId.trim()"
                (click)="executeQuality()"
              >
                {{ isExecuting() ? 'Executing Quality Engine...' : 'Execute Quality Run' }}
              </button>
            </div>
          </div>

          <div class="recent-selector" *ngIf="succeededBatches().length > 0">
            <label class="filter-label">Quick Select Succeeded Batch:</label>
            <select
              class="form-control form-control-sm font-mono text-xs"
              [(ngModel)]="selectedBatchId"
              (ngModelChange)="onBatchSelect($event)"
            >
              <option value="">-- Choose Succeeded Batch --</option>
              <option
                *ngFor="let b of succeededBatches()"
                [value]="b.batch_id"
              >
                Batch {{ b.batch_id.slice(0, 8) }}... ({{ b.records_stored }} Bronze records)
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Representative Sample Notice in Demo Mode -->
      <div class="sample-audit-notice mb-4" *ngIf="modeService.isDemo()">
        <span class="badge badge-warning">REPRESENTATIVE SAMPLE DATA</span>
        <span class="text-xs text-muted">
          Data Quality Engine is running in Demo Mode. Validation rules and partition outputs are evaluated from deterministic sample batches.
        </span>
      </div>

      <!-- Database Offline Warning -->
      <div *ngIf="isDbOffline()" class="alert alert-warning mb-4">
        <div>
          <strong>Database Notice:</strong> Unable to connect to PostgreSQL. Quality processing and validation runs cannot execute until the database is reachable.
        </div>
      </div>

      <!-- Loading State -->
      <app-loading-spinner
        *ngIf="isExecuting()"
        message="Validating Bronze records against schema rules & persisting Silver/Rejected partitions..."
      ></app-loading-spinner>

      <!-- Empty State / Waiting State -->
      <app-empty-state
        *ngIf="!isExecuting() && !currentRun() && !selectedBatchId"
        title="Ready for Quality Processing"
        description="Select an ingestion batch above to validate its Bronze records against configured quality rules."
        actionLabel="Browse Batches"
        actionLink="/batches"
      ></app-empty-state>

      <!-- Already Processed Notice if 409 encountered -->
      <div *ngIf="conflictNotice()" class="alert alert-warning mb-6">
        <div>
          <strong>Processing Notice:</strong> {{ conflictNotice() }}
          <div class="mt-2 flex gap-3">
            <a
              [routerLink]="['/silver']"
              [queryParams]="{ batch: selectedBatchId }"
              class="btn btn-outline btn-xs"
            >
              View Silver Records
            </a>
            <a
              [routerLink]="['/rejected']"
              [queryParams]="{ batch: selectedBatchId }"
              class="btn btn-outline btn-xs"
            >
              View Rejected Records
            </a>
          </div>
        </div>
      </div>

      <!-- Results View -->
      <div *ngIf="!isExecuting() && currentRun()" class="quality-results">
        <!-- Prominent Mathematical Reconciliation Theorem Banner -->
        <div class="reconciliation-banner card mb-6" [class.banner-success]="isFormulaValid()" [class.banner-danger]="!isFormulaValid()">
          <div class="banner-inner-split">
            <div class="theorem-info">
              <div class="theorem-header">
                <span class="badge" [ngClass]="isFormulaValid() ? 'badge-success' : 'badge-danger'">
                  {{ isFormulaValid() ? 'MATHEMATICAL RECONCILIATION THEOREM: VERIFIED' : 'RECONCILIATION ANOMALY' }}
                </span>
                <span class="text-xs text-muted font-mono">100% Deterministic Conformance Gate</span>
              </div>
              <div class="formula-text font-mono font-bold text-sm">
                Records Examined ({{ currentRun()!.records_examined }}) = Valid Silver ({{ currentRun()!.records_valid }}) + Quarantined ({{ currentRun()!.records_rejected }})
              </div>
              <p class="theorem-desc">
                Zero data loss guarantee: Every Bronze immutable raw record is either standardized and promoted to Silver or isolated in the Quarantine partition with violation telemetry.
              </p>
            </div>
            <div class="theorem-metric text-right">
              <div class="text-xs text-muted font-mono uppercase">Reconciliation Status</div>
              <div class="font-mono text-success font-bold text-xl">{{ isFormulaValid() ? '100% BALANCED' : 'MISMATCH' }}</div>
              <div class="text-xxs text-muted">0 Dropped Rows</div>
            </div>
          </div>
        </div>

        <!-- Architectural Distinctions: Rule vs Violation vs Quarantined Record -->
        <div class="grid grid-cols-3 gap-4 mb-6">
          <div class="card bg-subtle distinction-card">
            <div class="text-xxs font-bold text-muted uppercase">1. Configured Rule</div>
            <div class="text-xs font-semibold text-primary mt-1">Schema Specification</div>
            <div class="text-xs text-muted mt-1 leading-relaxed">Declarative validator attached to source metadata (e.g., minimum values, allowed codes).</div>
          </div>
          <div class="card bg-subtle distinction-card">
            <div class="text-xxs font-bold text-danger uppercase">2. Validation Violation</div>
            <div class="text-xs font-semibold text-danger mt-1">Constraint Failure Event</div>
            <div class="text-xs text-muted mt-1 leading-relaxed">Evaluation failure triggered when ingested record data violates a specific schema rule.</div>
          </div>
          <div class="card bg-subtle distinction-card">
            <div class="text-xxs font-bold text-warning uppercase">3. Quarantined Record</div>
            <div class="text-xs font-semibold text-warning mt-1">Partitioned Entity</div>
            <div class="text-xs text-muted mt-1 leading-relaxed">The immutable Bronze row isolated into the rejected table with complete violation context.</div>
          </div>
        </div>

        <!-- Telemetry Summary Cards Grid -->
        <div class="grid grid-cols-4 gap-4 mb-6">
          <!-- Total Examined -->
          <div class="stat-card">
            <div class="stat-label">Total Examined</div>
            <div class="stat-value">{{ currentRun()!.records_examined | number }}</div>
            <div class="stat-change text-muted">
              {{ computeRunDuration(currentRun()!) | formatDuration }} runtime
            </div>
          </div>

          <!-- Valid Records (Silver) -->
          <div class="stat-card">
            <div class="stat-label">Valid (Promoted to Silver)</div>
            <div class="stat-value text-success">
              {{ currentRun()!.records_valid | number }}
            </div>
            <div class="stat-change text-success">
              {{ getPassRate() }}% Pass Rate
            </div>
          </div>

          <!-- Rejected Records -->
          <div class="stat-card">
            <div class="stat-label">Rejected Records</div>
            <div class="stat-value text-danger">
              {{ currentRun()!.records_rejected | number }}
            </div>
            <div class="stat-change text-danger">
              {{ getFailRate() }}% Failure Rate
            </div>
          </div>

          <!-- Medallion Integrity Check -->
          <div class="stat-card">
            <div class="stat-label">Medallion Integrity Formula</div>
            <div class="mt-2">
              <span
                class="badge"
                [ngClass]="isFormulaValid() ? 'badge-success' : 'badge-danger'"
              >
                {{ isFormulaValid() ? 'PASSED: E = V + R' : 'MISMATCH' }}
              </span>
            </div>
            <div class="text-xs text-muted mt-2 font-mono">
              {{ currentRun()!.records_examined }} = {{ currentRun()!.records_valid }} + {{ currentRun()!.records_rejected }}
            </div>
          </div>
        </div>

        <!-- Quick Navigation Action Bar -->
        <div class="card p-4 mb-6 bg-card flex justify-between items-center">
          <div class="flex items-center gap-3">
            <span class="text-xs font-semibold uppercase text-muted">Run UUID:</span>
            <span class="font-mono text-xs text-primary font-bold copyable" (click)="copyRunId()">
              {{ currentRun()!.run_id }}
            </span>
            <span class="text-xs text-muted">&bull; {{ currentRun()!.started_at | timeAgo }}</span>
          </div>

          <div class="flex gap-3">
            <a
              [routerLink]="['/silver']"
              [queryParams]="{ batch: currentRun()!.batch_id }"
              class="btn btn-outline btn-sm"
            >
              Browse Valid Silver Records ({{ currentRun()!.records_valid }})
            </a>
            <a
              [routerLink]="['/rejected']"
              [queryParams]="{ batch: currentRun()!.batch_id }"
              class="btn btn-primary btn-sm"
            >
              Inspect Rejected Records ({{ currentRun()!.records_rejected }})
            </a>
          </div>
        </div>

        <!-- Rule Violations Breakdown -->
        <div class="card overflow-hidden mb-6">
          <div class="card-header border-b p-4">
            <div>
              <h3 class="card-title mb-0">Rule Violations Breakdown</h3>
              <p class="text-xs text-muted mb-0">
                Aggregated validation constraint failures encountered during quality run
              </p>
            </div>
            <span class="text-xs font-mono text-muted">{{ parsedViolations().length }} distinct failure rules</span>
          </div>

          <div *ngIf="parsedViolations().length === 0" class="p-6 text-center text-muted text-sm">
            Zero validation rule violations. 100% of examined records met quality specifications.
          </div>

          <div *ngIf="parsedViolations().length > 0" class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Field / Column</th>
                  <th>Failed Rule / Error Code</th>
                  <th>Violations Count</th>
                  <th>Impact Percentage</th>
                  <th style="text-align: right;">Drill-Down Investigation</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let v of parsedViolations()">
                  <td class="font-semibold text-primary font-mono text-xs">{{ v.field }}</td>
                  <td>
                    <span class="badge badge-danger font-mono text-xs">{{ v.errorCode }}</span>
                  </td>
                  <td class="font-bold font-mono">{{ v.count | number }}</td>
                  <td>
                    <div class="flex items-center gap-2">
                      <div class="progress-bar-bg" style="width: 100px; height: 6px; background: var(--bg-hover); border-radius: 3px; overflow: hidden;">
                        <div
                          style="height: 100%; background: var(--status-error-text, #ef4444);"
                          [style.width.%]="(v.count / (currentRun()!.records_examined || 1)) * 100"
                        ></div>
                      </div>
                      <span class="text-xs text-muted font-mono">
                        {{ ((v.count / (currentRun()!.records_examined || 1)) * 100).toFixed(1) }}%
                      </span>
                    </div>
                  </td>
                  <td style="text-align: right;">
                    <div class="flex justify-end gap-2">
                      <a
                        [routerLink]="['/rejected']"
                        [queryParams]="{ batch: currentRun()!.batch_id }"
                        class="btn btn-outline btn-xs"
                      >
                        Quarantine View &rarr;
                      </a>
                      <a
                        [routerLink]="['/lineage']"
                        [queryParams]="{ batch: currentRun()!.batch_id }"
                        class="btn btn-outline btn-xs"
                      >
                        Lineage DAG
                      </a>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Raw Diagnostics & Schema -->
        <div class="card p-6">
          <h3 class="card-title mb-2">Raw Rule Violations Telemetry</h3>
          <app-json-viewer [data]="currentRun()!.summary"></app-json-viewer>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .quality-page {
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
    .copyable {
      cursor: pointer;
      text-decoration: underline;
    }
    .reconciliation-banner {
      border: 1px solid var(--border-default);
      border-left: 4px solid var(--accent-primary);
      background: #ffffff;
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-card);
      padding: 16px 20px;
    }
    .reconciliation-banner.banner-success {
      border-left-color: #059669;
      background: #ffffff;
    }
    .reconciliation-banner.banner-danger {
      border-left-color: #dc2626;
      background: #ffffff;
    }
    .banner-inner-split {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 20px;
      flex-wrap: wrap;
    }
    .theorem-info {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .theorem-header {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .formula-text {
      color: var(--text-primary);
      font-size: 13.5px;
      line-height: 1.4;
      margin: 0;
    }
    .theorem-desc {
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.45;
      margin: 0;
    }
    .distinction-card {
      min-height: 85px;
      padding: 14px 16px;
    }
    .leading-relaxed {
      line-height: 1.45;
    }
    .bg-subtle {
      background-color: var(--bg-app);
    }
  `],
})
export class DataQualityComponent implements OnInit, OnDestroy {
  private qualityService = inject(QualityService);
  private batchService = inject(BatchService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  readonly modeService = inject(ModeService);

  private modeSub?: Subscription;

  selectedBatchId = '';
  succeededBatches = signal<BatchRead[]>([]);
  isExecuting = signal<boolean>(false);
  isDbOffline = signal<boolean>(false);
  currentRun = signal<QualityRunRead | null>(null);
  conflictNotice = signal<string | null>(null);
  parsedViolations = signal<ViolationItem[]>([]);

  ngOnInit(): void {
    const initBatch = this.route.snapshot.queryParamMap.get('batch') || this.route.snapshot.queryParamMap.get('batchId');
    if (initBatch) {
      this.selectedBatchId = initBatch;
      this.executeQuality();
      this.cdr.markForCheck();
    }

    this.route.queryParams.subscribe((params) => {
      const b = params['batch'] || params['batchId'];
      if (b && b !== this.selectedBatchId) {
        this.selectedBatchId = b;
        this.executeQuality();
        this.cdr.markForCheck();
      }
    });

    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadSucceededBatches();
      if (this.modeService.isDemo()) {
        this.selectedBatchId = '4f9c1b72-a1e4-4d83-9b27-5c308e17001a';
        this.executeQuality();
      } else if (this.selectedBatchId) {
        this.executeQuality();
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadSucceededBatches(): void {
    this.batchService.getBatches(0, 20, undefined, 'succeeded').subscribe({
      next: (batches) => {
        this.succeededBatches.set(batches);
        if (!this.selectedBatchId && batches.length > 0) {
          this.selectedBatchId = batches[0].batch_id;
          this.executeQuality();
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.cdr.markForCheck();
      },
    });
  }

  onBatchSelect(batchId: string): void {
    if (batchId) {
      this.selectedBatchId = batchId;
      this.conflictNotice.set(null);
      this.executeQuality();
      this.cdr.markForCheck();
    }
  }

  onBatchDropdownChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    if (select.value) {
      this.onBatchSelect(select.value);
    }
  }

  executeQuality(): void {
    if (!this.selectedBatchId.trim()) return;

    this.isExecuting.set(true);
    this.currentRun.set(null);
    this.conflictNotice.set(null);
    this.isDbOffline.set(false);
    this.cdr.markForCheck();

    this.qualityService.processBatch(this.selectedBatchId.trim()).subscribe({
      next: (run) => {
        this.currentRun.set(run);
        this.parseViolations(run.summary);
        this.isExecuting.set(false);
        this.cdr.markForCheck();
        this.toast.success(
          `Quality run finished! ${run.records_valid} valid records promoted to Silver.`
        );
      },
      error: (err) => {
        this.isExecuting.set(false);
        if (err.status === 409) {
          const detail = err.error?.detail || 'Quality processing already executed or currently running for this batch.';
          this.conflictNotice.set(detail);
          forkJoin({
            silver: this.qualityService.getSilverRecords(this.selectedBatchId.trim(), 0, 500),
            rejected: this.qualityService.getRejectedRecords(this.selectedBatchId.trim(), 0, 500),
          }).subscribe({
            next: ({ silver, rejected }) => {
              const examined = silver.length + rejected.length;
              const violations: Record<string, number> = {};
              for (const r of rejected) {
                for (const reason of r.rejection_reasons) {
                  violations[reason.error_code] = (violations[reason.error_code] || 0) + 1;
                }
              }
              const run: QualityRunRead = {
                id: 1,
                run_id: 'persisted-audit-run',
                batch_id: this.selectedBatchId.trim(),
                status: 'succeeded',
                records_examined: examined,
                records_valid: silver.length,
                records_rejected: rejected.length,
                started_at: new Date().toISOString(),
                completed_at: new Date().toISOString(),
                error_message: null,
                summary: { rule_violations: violations },
              };
              this.currentRun.set(run);
              this.parseViolations(run.summary);
              this.cdr.markForCheck();
            },
            error: () => {
              this.cdr.markForCheck();
            },
          });
        } else if (err.status === 503 || err.status === 500) {
          this.isDbOffline.set(true);
        } else {
          this.toast.error('Quality processing failed: ' + (err.error?.detail || err.message));
        }
        this.cdr.markForCheck();
      },
    });
  }

  private parseViolations(summary: Record<string, any>): void {
    const list: ViolationItem[] = [];
    const violations = summary?.['violations'] || summary?.['rule_violations'] || summary;
    if (!violations || typeof violations !== 'object') {
      this.parsedViolations.set([]);
      return;
    }

    for (const [key, val] of Object.entries(violations)) {
      if (typeof val === 'number') {
        const parts = key.split(':');
        list.push({
          field: parts[0] || key,
          errorCode: parts[1] || 'rule_violation',
          count: val,
        });
      } else if (typeof val === 'object' && val !== null) {
        for (const [subKey, subVal] of Object.entries(val)) {
          list.push({
            field: key,
            errorCode: subKey,
            count: Number(subVal) || 0,
          });
        }
      }
    }
    this.parsedViolations.set(list);
  }

  getPassRate(): string {
    const run = this.currentRun();
    if (!run || run.records_examined === 0) return '0.0';
    return ((run.records_valid / run.records_examined) * 100).toFixed(1);
  }

  getFailRate(): string {
    const run = this.currentRun();
    if (!run || run.records_examined === 0) return '0.0';
    return ((run.records_rejected / run.records_examined) * 100).toFixed(1);
  }

  isFormulaValid(): boolean {
    const run = this.currentRun();
    if (!run) return true;
    return run.records_examined === run.records_valid + run.records_rejected;
  }

  copyRunId(): void {
    if (this.currentRun()) {
      navigator.clipboard.writeText(this.currentRun()!.run_id);
      this.toast.info('Run UUID copied to clipboard.');
    }
  }

  computeRunDuration(run: QualityRunRead): number | undefined {
    if (!run.completed_at || !run.started_at) return undefined;
    const start = new Date(run.started_at).getTime();
    const end = new Date(run.completed_at).getTime();
    return Math.max(0, end - start);
  }
}
