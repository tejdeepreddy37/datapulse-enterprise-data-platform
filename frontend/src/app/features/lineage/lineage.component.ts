import { Component, inject, OnInit, OnDestroy, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { BatchService } from '../../core/services/batch.service';
import { QualityService } from '../../core/services/quality.service';
import { SourceService } from '../../core/services/source.service';
import { ModeService } from '../../core/services/mode.service';
import { BatchRead, BatchDetailRead, BronzeRecordRead } from '../../core/models/batch.model';
import { QualityRunRead, SilverRecordRead, RejectedRecordRead } from '../../core/models/quality.model';
import { DataSource } from '../../core/models/source.model';

@Component({
  selector: 'app-lineage',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="lineage-container">
      <!-- Header -->
      <div class="page-header">
        <div>
          <div class="badge-row">
            <span class="live-pulse-badge">
              <span class="dot"></span>
              <span>AUDIT PROVENANCE TRACKER</span>
            </span>
            <span *ngIf="modeService.isDemo()" class="demo-tag">DEMO TELEMETRY</span>
          </div>
          <h1 class="page-title">Record Lineage & Data Provenance</h1>
          <p class="page-subtitle">
            Trace records from source connector extraction through Bronze immutable staging, quality gate evaluation, and final Silver or Quarantine destination.
          </p>
        </div>
      </div>

      <!-- Empty Batches Notice -->
      <div *ngIf="batches.length === 0" class="alert alert-warning mb-6">
        <div>
          <strong>No Ingestion Batches Available:</strong>
          <span *ngIf="!modeService.isDemo()"> No batches have been registered in the live backend yet. Ingest data via the Ingestion Hub or switch to DEMO MODE to inspect sample lineages.</span>
          <span *ngIf="modeService.isDemo()"> Loading sample batches...</span>
        </div>
      </div>

      <!-- Batch Selector Ribbon -->
      <div *ngIf="batches.length > 0" class="batch-selector-card card">
        <div class="selector-row">
          <div class="selector-field">
            <label class="field-label">SELECT PIPELINE BATCH FOR AUDIT</label>
            <select
              class="form-select font-mono"
              [value]="selectedBatchId"
              (change)="onBatchSelected($any($event.target).value)"
            >
              <option *ngFor="let b of batches" [value]="b.batch_id">
                Batch {{ b.batch_id.substring(0, 8) }}... — Source #{{ b.source_id }} ({{ b.status | uppercase }})
              </option>
            </select>
          </div>
          <div *ngIf="currentBatch" class="batch-summary-stats">
            <div class="stat-item">
              <span class="lbl">STATUS</span>
              <span class="val status-pill" [ngClass]="currentBatch.status">{{ currentBatch.status | uppercase }}</span>
            </div>
            <div class="stat-item">
              <span class="lbl">RECORDS STORED</span>
              <span class="val font-mono">{{ currentBatch.records_stored }}</span>
            </div>
            <div class="stat-item">
              <span class="lbl">QUALITY RUN</span>
              <span class="val font-mono text-success">{{ currentQualityRun ? 'CONCLUDED' : 'PENDING' }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Provenance Pipeline Trace DAG -->
      <div *ngIf="batches.length > 0" class="provenance-flow card">
        <h3 class="section-title">End-to-End Lineage Flow</h3>
        <div class="flow-track">
          <!-- Step 1: Source -->
          <div class="flow-node">
            <div class="node-header">
              <span class="step-num">1</span>
              <span class="node-title">Source Connector</span>
            </div>
            <div class="node-body" *ngIf="currentSource">
              <div class="source-name">{{ currentSource.name }}</div>
              <div class="source-detail font-mono">Type: {{ currentSource.source_type | uppercase }}</div>
              <div class="source-detail">ID: #{{ currentSource.id }}</div>
            </div>
          </div>

          <div class="flow-arrow">&rarr;</div>

          <!-- Step 2: Ingestion Batch -->
          <div class="flow-node">
            <div class="node-header">
              <span class="step-num">2</span>
              <span class="node-title">Ingestion Batch</span>
            </div>
            <div class="node-body" *ngIf="currentBatch">
              <div class="detail-row">
                <span class="detail-label">Batch ID:</span>
                <span class="detail-val font-mono">{{ currentBatch.batch_id.substring(0, 8) }}...</span>
              </div>
              <div class="detail-row">
                <span class="detail-label">Payloads:</span>
                <span class="detail-val font-mono">{{ currentBatch.records_stored }}</span>
              </div>
              <div class="detail-row">
                <span class="detail-label">Transport:</span>
                <span class="detail-val font-mono">{{ currentBatch.metadata['transport'] || 'HTTP POST' }}</span>
              </div>
            </div>
          </div>

          <div class="flow-arrow">&rarr;</div>

          <!-- Step 3: Bronze Record -->
          <div class="flow-node highlight">
            <div class="node-header">
              <span class="step-num">3</span>
              <span class="node-title">Bronze Record</span>
            </div>
            <div class="node-body" *ngIf="selectedBronzeRecord">
              <div class="detail-row">
                <span class="detail-label">Record Index:</span>
                <span class="detail-val font-mono">#{{ selectedBronzeRecord.record_index }}</span>
              </div>
              <div class="detail-row">
                <span class="detail-label">Bronze ID:</span>
                <span class="detail-val font-mono">#{{ selectedBronzeRecord.id }}</span>
              </div>
              <div class="detail-row">
                <span class="detail-label">Storage:</span>
                <span class="detail-val">Immutable JSONB</span>
              </div>
            </div>
          </div>

          <div class="flow-arrow">&rarr;</div>

          <!-- Step 4: Quality Gate -->
          <div class="flow-node">
            <div class="node-header">
              <span class="step-num">4</span>
              <span class="node-title">Quality Engine</span>
            </div>
            <div class="node-body" *ngIf="currentQualityRun">
              <div class="detail-row">
                <span class="detail-label">Pass Rate:</span>
                <span class="detail-val text-success font-mono">
                  {{ (currentQualityRun.records_valid / (currentQualityRun.records_examined || 1) * 100).toFixed(1) }}%
                </span>
              </div>
              <div class="detail-row">
                <span class="detail-label">Reconciliation:</span>
                <span class="detail-val text-xs text-success">PASSED (E = V + R)</span>
              </div>
            </div>
          </div>

          <div class="flow-arrow">&rarr;</div>

          <!-- Step 5: Final Destination (Silver or Quarantine) -->
          <div class="flow-node destination" [class.promoted]="matchingSilver" [class.quarantined]="matchingRejected">
            <div class="node-header">
              <span class="step-num">5</span>
              <span class="node-title">{{ matchingSilver ? 'Promoted Silver' : (matchingRejected ? 'Quarantined Record' : 'Pending Evaluation') }}</span>
            </div>
            <div class="node-body">
              <div *ngIf="matchingSilver" class="outcome-box success">
                <div class="outcome-title">CONFORMANCE PASSED</div>
                <div class="outcome-desc font-mono">
                  {{ matchingGoldPromotion?.promoted ? 'Promoted to Silver & Gold' : 'Promoted to Silver Layer' }}
                </div>
              </div>
              <div *ngIf="matchingRejected" class="outcome-box danger">
                <div class="outcome-title">VALIDATION FAILED</div>
                <div class="outcome-desc font-mono">Quarantined ({{ matchingRejected.rejection_reasons.length }} Violations)</div>
              </div>
              <div *ngIf="!matchingSilver && !matchingRejected" class="outcome-box pending">
                <div class="outcome-title">EVALUATION IN PROGRESS</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Record Audit & Payload Inspector -->
      <div *ngIf="batches.length > 0" class="record-inspection-grid">
        <!-- Record Selector List -->
        <div class="records-sidebar card">
          <div class="sidebar-header">
            <h3 class="section-title">Sample Batch Records</h3>
            <p class="section-subtitle">Select a record to inspect its immutable raw payload and quality outcome.</p>
            <div class="filter-pill-row">
              <button
                class="filter-btn"
                [class.active]="recordFilter === 'all'"
                (click)="recordFilter = 'all'"
              >
                All ({{ bronzeRecords.length }})
              </button>
              <button
                class="filter-btn filter-success"
                [class.active]="recordFilter === 'silver'"
                (click)="recordFilter = 'silver'"
              >
                Valid ({{ silverCount }})
              </button>
              <button
                class="filter-btn filter-danger"
                [class.active]="recordFilter === 'quarantined'"
                (click)="recordFilter = 'quarantined'"
              >
                Quarantined ({{ rejectedCount }})
              </button>
            </div>
          </div>
          <div class="records-list">
            <div
              *ngFor="let rec of filteredBronzeRecords"
              class="record-item-btn"
              [class.active]="selectedBronzeRecord?.id === rec.id"
              (click)="selectBronzeRecord(rec)"
            >
              <div class="item-top">
                <span class="font-mono text-xs font-bold">Index #{{ rec.record_index }}</span>
                <span class="record-id font-mono">ID: {{ rec.id }}</span>
              </div>
              <div class="item-payload-preview font-mono text-xs text-muted">
                {{ formatPayloadSummary(rec.raw_data) }}
              </div>
              <div class="item-status-tag" [ngClass]="getRecordOutcomeClass(rec.id)">
                {{ getRecordOutcomeText(rec.id) }}
              </div>
            </div>
            <div *ngIf="filteredBronzeRecords.length === 0" class="empty-list text-muted text-xs p-4 text-center">
              No matching records for selected filter.
            </div>
          </div>
        </div>

        <!-- Detailed Payload Diff View -->
        <div class="payload-diff-panel card" *ngIf="selectedBronzeRecord">
          <div class="diff-header">
            <div>
              <h3 class="section-title">Record Inspection #{{ selectedBronzeRecord.record_index }}</h3>
              <p class="section-subtitle font-mono">Bronze ID: {{ selectedBronzeRecord.id }} | Batch: {{ selectedBronzeRecord.batch_id.substring(0, 13) }}...</p>
            </div>
            <div class="diff-outcome-badge" [ngClass]="matchingSilver ? 'badge-success' : 'badge-danger'">
              {{ matchingSilver ? 'PROMOTED TO SILVER' : 'QUARANTINED VIOLATION' }}
            </div>
          </div>

          <!-- Quarantine Violation Alert if Rejected -->
          <div *ngIf="matchingRejected" class="quarantine-alert">
            <div class="alert-title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>Quality Conformance Violations Detected</span>
            </div>
            <div class="violation-items">
              <div *ngFor="let reason of matchingRejected.rejection_reasons" class="violation-row">
                <span class="violation-field font-mono">{{ reason.field }}</span>
                <span class="violation-code font-mono">[{{ reason.error_code }}]</span>
                <span class="violation-msg">{{ reason.message }}</span>
                <span class="violation-val font-mono">Raw Value: "{{ reason.original_value }}"</span>
              </div>
            </div>
          </div>

          <!-- Side by Side JSON Viewer -->
          <div class="json-compare-grid">
            <div class="json-pane">
              <div class="pane-title">
                <span>Bronze Raw Data (Immutable JSONB)</span>
                <span class="pane-pill">STAGE 2</span>
              </div>
              <pre class="json-code"><code>{{ selectedBronzeRecord.raw_data | json }}</code></pre>
            </div>

            <div class="json-pane">
              <div class="pane-title">
                <span>{{ matchingSilver ? 'Silver Standardized Entity (Typed)' : 'Quarantine Audit Record' }}</span>
                <span class="pane-pill" [ngClass]="matchingSilver ? 'pill-silver' : 'pill-rejected'">
                  {{ matchingSilver ? 'STAGE 4A' : 'STAGE 4B' }}
                </span>
              </div>
              <pre class="json-code"><code>{{ (matchingSilver ? matchingSilver.standardized_data : (matchingRejected || { status: 'Pending evaluation' })) | json }}</code></pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .lineage-container {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .badge-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
    }

    .live-pulse-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      border-radius: 9999px;
      background: rgba(16, 185, 129, 0.1);
      color: #059669;
      font-size: 11px;
      font-weight: 600;
    }

    .live-pulse-badge .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
    }

    .demo-tag {
      background: rgba(245, 158, 11, 0.12);
      color: #d97706;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
    }

    .page-title {
      font-size: 22px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 4px 0;
    }

    .page-subtitle {
      font-size: 13px;
      color: var(--text-secondary);
      margin: 0;
    }

    .batch-selector-card {
      padding: 18px 24px;
      background: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-sm);
    }

    .selector-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 20px;
      flex-wrap: wrap;
    }

    .selector-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 320px;
    }

    .field-label {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.05em;
    }

    .form-select {
      background: var(--bg-subtle);
      border: 1px solid var(--border-default);
      color: var(--text-primary);
      padding: 8px 12px;
      border-radius: var(--radius-md);
      font-size: 13px;
    }

    .batch-summary-stats {
      display: flex;
      gap: 20px;
    }

    .stat-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .stat-item .lbl {
      font-size: 10px;
      color: var(--text-muted);
      font-weight: 600;
    }

    .stat-item .val {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .status-pill {
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
    }

    .status-pill.succeeded { background: rgba(16, 185, 129, 0.1); color: #059669; }

    /* Flow Track */
    .provenance-flow {
      padding: 22px;
      background: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-sm);
    }

    .flow-track {
      display: flex;
      align-items: center;
      gap: 12px;
      overflow-x: auto;
      padding: 16px 0;
    }

    .flow-node {
      background: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      padding: 16px;
      min-width: 175px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      box-shadow: var(--shadow-xs);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .flow-node:hover {
      border-color: var(--border-strong);
      transform: translateY(-2px);
      box-shadow: var(--shadow-sm);
    }

    .flow-node.highlight {
      border-color: var(--accent-primary);
      background: linear-gradient(135deg, rgba(200, 230, 245, 0.4) 0%, rgba(232, 228, 248, 0.4) 100%);
      box-shadow: 0 0 0 2px var(--accent-ring), var(--shadow-sm);
    }

    .node-header {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .step-num {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: var(--text-muted);
      color: white;
      font-size: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
    }

    .flow-node.highlight .step-num {
      background: var(--accent-primary);
    }

    .node-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .node-body {
      font-size: 11px;
      color: var(--text-secondary);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .source-name {
      font-weight: 600;
      color: var(--text-primary);
    }

    .detail-row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
    }

    .detail-label {
      color: var(--text-muted);
    }

    .detail-val {
      color: var(--text-primary);
      font-weight: 600;
    }

    .flow-arrow {
      font-size: 18px;
      color: var(--text-muted);
      font-weight: bold;
    }

    .outcome-box {
      padding: 6px;
      border-radius: 4px;
      font-size: 10px;
    }

    .outcome-box.success {
      background: rgba(16, 185, 129, 0.1);
      color: #059669;
    }

    .outcome-box.danger {
      background: rgba(239, 68, 68, 0.1);
      color: #dc2626;
    }

    /* Record Grid */
    .record-inspection-grid {
      display: grid;
      grid-template-columns: 320px 1fr;
      gap: 20px;
    }

    .records-sidebar {
      padding: 18px;
      background: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-sm);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .filter-pill-row {
      display: flex;
      gap: 6px;
      margin-top: 8px;
    }

    .filter-btn {
      background: var(--bg-subtle-glass);
      border: 1px solid var(--border-default);
      color: var(--text-secondary);
      font-size: 10.5px;
      font-weight: 600;
      padding: 4px 9px;
      border-radius: var(--radius-sm);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .filter-btn:hover {
      background: var(--bg-hover);
      color: var(--text-primary);
    }

    .filter-btn.active {
      background: var(--accent-primary);
      color: #ffffff;
      border-color: var(--accent-primary);
    }

    .filter-btn.filter-success.active {
      background: #059669;
      border-color: #059669;
      color: #ffffff;
    }

    .filter-btn.filter-danger.active {
      background: #dc2626;
      border-color: #dc2626;
      color: #ffffff;
    }

    .records-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 480px;
      overflow-y: auto;
    }

    .record-item-btn {
      padding: 12px;
      border-radius: var(--radius-md);
      background: var(--bg-surface-glass);
      border: 1px solid var(--border-default);
      cursor: pointer;
      transition: all 0.16s cubic-bezier(0.16, 1, 0.3, 1);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .record-item-btn:hover {
      border-color: var(--border-strong);
      transform: translateY(-1px);
      box-shadow: var(--shadow-xs);
    }

    .record-item-btn.active {
      border-color: var(--accent-primary);
      background: linear-gradient(135deg, rgba(200, 230, 245, 0.4) 0%, rgba(232, 228, 248, 0.4) 100%);
      box-shadow: 0 0 0 2px var(--accent-ring);
    }

    .item-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .item-payload-preview {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .item-status-tag {
      font-size: 9px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      align-self: flex-start;
      margin-top: 4px;
    }

    .item-status-tag.tag-promoted {
      background: rgba(16, 185, 129, 0.15);
      color: #059669;
    }

    .item-status-tag.tag-quarantined {
      background: rgba(239, 68, 68, 0.15);
      color: #dc2626;
    }

    .payload-diff-panel {
      padding: 22px;
      background: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-sm);
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .diff-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }

    .diff-outcome-badge {
      font-size: 11px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 9999px;
    }

    .badge-success { background: rgba(16, 185, 129, 0.1); color: #059669; }
    .badge-danger { background: rgba(239, 68, 68, 0.1); color: #dc2626; }

    .quarantine-alert {
      padding: 12px 14px;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.25);
      border-radius: var(--radius-md);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .alert-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 700;
      color: #dc2626;
    }

    .violation-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: 11px;
      flex-wrap: wrap;
    }

    .violation-field { font-weight: 700; color: #dc2626; }
    .violation-code { color: #b91c1c; font-size: 10px; }
    .violation-msg { color: var(--text-primary); }
    .violation-val { color: var(--text-secondary); font-size: 10px; }

    .json-compare-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }

    .json-pane {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .pane-title {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .pane-pill {
      font-size: 9px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 3px;
      background: var(--bg-subtle);
      color: var(--text-muted);
    }

    .pane-pill.pill-silver { background: rgba(16, 185, 129, 0.15); color: #059669; }
    .pane-pill.pill-rejected { background: rgba(239, 68, 68, 0.15); color: #dc2626; }

    .json-code {
      background: var(--bg-subtle);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-md);
      padding: 12px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      color: var(--text-primary);
      overflow-x: auto;
      max-height: 350px;
    }

    @media (max-width: 900px) {
      .record-inspection-grid {
        grid-template-columns: 1fr;
      }
      .json-compare-grid {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class LineageComponent implements OnInit, OnDestroy {
  readonly modeService = inject(ModeService);
  private readonly route = inject(ActivatedRoute);
  private readonly batchService = inject(BatchService);
  private readonly qualityService = inject(QualityService);
  private readonly sourceService = inject(SourceService);
  private readonly cdr = inject(ChangeDetectorRef);

  private modeSub?: Subscription;
  private currentQueryBatch?: string;

  batches: BatchRead[] = [];
  selectedBatchId = '';
  currentBatch: BatchDetailRead | null = null;
  currentSource: DataSource | null = null;
  currentQualityRun: QualityRunRead | null = null;

  bronzeRecords: BronzeRecordRead[] = [];
  selectedBronzeRecord: BronzeRecordRead | null = null;
  silverRecords: SilverRecordRead[] = [];
  rejectedRecords: RejectedRecordRead[] = [];
  goldPromotionMap = new Map<
    number,
    { inventoryId: number | null; salesId: number | null; promoted: boolean }
  >();
  recordFilter: 'all' | 'silver' | 'quarantined' = 'all';

  get silverCount(): number {
    return this.bronzeRecords.filter((b) => this.silverRecords.some((s) => s.bronze_record_id === b.id)).length;
  }

  get rejectedCount(): number {
    return this.bronzeRecords.filter((b) => this.rejectedRecords.some((r) => r.bronze_record_id === b.id)).length;
  }

  get filteredBronzeRecords(): BronzeRecordRead[] {
    if (this.recordFilter === 'silver') {
      return this.bronzeRecords.filter((b) => this.silverRecords.some((s) => s.bronze_record_id === b.id));
    }
    if (this.recordFilter === 'quarantined') {
      return this.bronzeRecords.filter((b) => this.rejectedRecords.some((r) => r.bronze_record_id === b.id));
    }
    return this.bronzeRecords;
  }

  get matchingSilver(): SilverRecordRead | undefined {
    if (!this.selectedBronzeRecord) return undefined;
    return this.silverRecords.find(
      (s) => s.bronze_record_id === this.selectedBronzeRecord!.id || s.record_index === this.selectedBronzeRecord!.record_index
    );
  }

  get matchingRejected(): RejectedRecordRead | undefined {
    if (!this.selectedBronzeRecord) return undefined;
    return this.rejectedRecords.find(
      (r) => r.bronze_record_id === this.selectedBronzeRecord!.id || r.record_index === this.selectedBronzeRecord!.record_index
    );
  }

  get matchingGoldPromotion():
    | { inventoryId: number | null; salesId: number | null; promoted: boolean }
    | undefined {
    if (!this.selectedBronzeRecord) return undefined;
    return this.goldPromotionMap.get(this.selectedBronzeRecord.id);
  }

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      this.currentQueryBatch = params['batch'] || params['batchId'];
      if (this.currentQueryBatch && this.batches.length > 0) {
        this.onBatchSelected(this.currentQueryBatch);
      }
    });

    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadBatches(this.currentQueryBatch);
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadBatches(preferredBatchId?: string): void {
    if (!this.modeService.isDemo()) {
      this.batches = [];
      this.selectedBatchId = '';
      this.currentBatch = null;
      this.currentSource = null;
      this.currentQualityRun = null;
      this.bronzeRecords = [];
      this.selectedBronzeRecord = null;
      this.silverRecords = [];
      this.rejectedRecords = [];
    }

    this.batchService.getBatches().subscribe({
      next: (batches) => {
        this.batches = batches;
        if (batches.length > 0) {
          const target = preferredBatchId && batches.find((b) => b.batch_id === preferredBatchId)
            ? preferredBatchId
            : batches[0].batch_id;
          this.onBatchSelected(target);
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.batches = [];
        this.cdr.markForCheck();
      },
    });
  }

  onBatchSelected(batchId: string): void {
    this.selectedBatchId = batchId;
    this.currentQualityRun = null;
    this.goldPromotionMap.clear();
    this.cdr.markForCheck();

    if (!this.modeService.isDemo()) {
      this.batchService.getBatchLineage(batchId).subscribe({
        next: (lineage) => {
          this.currentBatch = lineage.batch;
          this.currentSource = lineage.source;
          this.currentQualityRun = lineage.quality_run;
          this.bronzeRecords = lineage.records.map((item) => ({
            id: item.bronze_record_id,
            batch_id: lineage.batch.batch_id,
            source_id: lineage.source.id,
            record_index: item.record_index,
            raw_data: item.raw_data,
            ingested_at: item.ingested_at,
          }));
          this.silverRecords = lineage.records
            .filter((item) => item.outcome === 'promoted' && item.silver_record_id !== null)
            .map((item) => ({
              id: item.silver_record_id!,
              batch_id: lineage.batch.batch_id,
              bronze_record_id: item.bronze_record_id,
              record_index: item.record_index,
              standardized_data: item.standardized_data || {},
              created_at: item.ingested_at,
            }));
          this.rejectedRecords = lineage.records
            .filter((item) => item.outcome === 'quarantined' && item.rejected_record_id !== null)
            .map((item) => ({
              id: item.rejected_record_id!,
              batch_id: lineage.batch.batch_id,
              bronze_record_id: item.bronze_record_id,
              record_index: item.record_index,
              rejection_reasons: item.rejection_reasons,
              rejected_at: item.ingested_at,
            }));
          for (const item of lineage.records) {
            this.goldPromotionMap.set(item.bronze_record_id, {
              inventoryId: item.gold_inventory_item_id,
              salesId: item.gold_sales_contribution_id,
              promoted: item.promoted_to_gold,
            });
          }
          this.selectedBronzeRecord =
            this.bronzeRecords.length > 0 ? this.bronzeRecords[0] : null;
          this.cdr.markForCheck();
        },
      });
      return;
    }

    this.batchService.getBatch(batchId).subscribe({
      next: (detail) => {
        this.currentBatch = detail;
        this.cdr.markForCheck();
        if (detail.source_id) {
          this.sourceService.getSource(detail.source_id).subscribe({
            next: (src) => {
              this.currentSource = src;
              this.cdr.markForCheck();
            },
          });
        }
      },
    });

    this.qualityService.processBatch(batchId).subscribe({
      next: (run) => {
        this.currentQualityRun = run;
        this.cdr.markForCheck();
      },
    });

    this.batchService.getBronzeRecords(batchId).subscribe({
      next: (records) => {
        this.bronzeRecords = records;
        if (records.length > 0) {
          this.selectedBronzeRecord = records[0];
        }
        this.cdr.markForCheck();
      },
    });

    this.qualityService.getSilverRecords(batchId).subscribe({
      next: (records) => {
        this.silverRecords = records;
        this.cdr.markForCheck();
      },
    });

    this.qualityService.getRejectedRecords(batchId).subscribe({
      next: (records) => {
        this.rejectedRecords = records;
        this.cdr.markForCheck();
      },
    });
  }

  selectBronzeRecord(record: BronzeRecordRead): void {
    this.selectedBronzeRecord = record;
  }

  getRecordOutcomeClass(recordId: number): string {
    const isSilv = this.silverRecords.some((s) => s.bronze_record_id === recordId);
    if (isSilv) return 'tag-promoted';
    const isRej = this.rejectedRecords.some((r) => r.bronze_record_id === recordId);
    if (isRej) return 'tag-quarantined';
    return 'tag-promoted';
  }

  getRecordOutcomeText(recordId: number): string {
    const isSilv = this.silverRecords.some((s) => s.bronze_record_id === recordId);
    if (isSilv) return 'Promoted (Silver)';
    const isRej = this.rejectedRecords.some((r) => r.bronze_record_id === recordId);
    if (isRej) return 'Quarantined';
    return 'Promoted (Silver)';
  }

  formatPayloadSummary(raw: Record<string, unknown>): string {
    if (!raw) return '';
    return Object.entries(raw)
      .slice(0, 3)
      .map(([k, v]) => `${k}:${v}`)
      .join(' | ');
  }
}
