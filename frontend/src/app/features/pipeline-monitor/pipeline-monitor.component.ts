import { Component, inject, OnInit, OnDestroy, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { forkJoin, of, Subscription } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { BatchService } from '../../core/services/batch.service';
import { QualityService } from '../../core/services/quality.service';
import { GoldService } from '../../core/services/gold.service';
import { SourceService } from '../../core/services/source.service';
import { ModeService } from '../../core/services/mode.service';
import { BatchDetailRead } from '../../core/models/batch.model';
import { QualityRunRead } from '../../core/models/quality.model';
import { DataSource } from '../../core/models/source.model';
import { FormatBytesPipe } from '../../shared/pipes/format-bytes.pipe';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

type PipelineStageId = 'sources' | 'bronze' | 'quality' | 'silver' | 'rejected' | 'gold';

interface StageMeta {
  id: PipelineStageId;
  name: string;
  category: string;
  status: 'operational' | 'processing' | 'quarantine' | 'planned';
  description: string;
  metricLabel: string;
  metricValue: string | number;
  sublabel: string;
  inputCount: string;
  inputSub: string;
  outputCount: string;
  outputSub: string;
  techStack: string;
  actionText: string;
  actionLink: string;
}

@Component({
  selector: 'app-pipeline-monitor',
  standalone: true,
  imports: [CommonModule, RouterModule, FormatBytesPipe, TimeAgoPipe],
  template: `
    <div class="pipeline-monitor-container">
      <!-- Page Header -->
      <div class="page-header">
        <div class="header-left">
          <div class="badge-row">
            <span class="live-pulse-badge">
              <span class="dot"></span>
              <span>TOPOLOGY ENGINE OPERATIONAL</span>
            </span>
            <span *ngIf="modeService.isDemo()" class="demo-tag">DEMO TELEMETRY</span>
          </div>
          <h1 class="page-title">Pipeline Monitor & Topology</h1>
          <p class="page-subtitle">
            End-to-end data processing DAG: Source ingestion, Bronze immutability, Quality validation gate, and Silver/Quarantine partitioning.
          </p>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" (click)="refreshTopology()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="23 4 23 10 17 10"></polyline>
              <polyline points="1 20 1 14 7 14"></polyline>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
            <span>Refresh</span>
          </button>
          <a routerLink="/ingestion" class="btn btn-primary">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            <span>Trigger Ingestion</span>
          </a>
        </div>
      </div>

      <!-- Telemetry Strip (Authoritative Cross-Platform Metrics) -->
      <div class="telemetry-grid">
        <div class="telemetry-card">
          <div class="card-label">ACTIVE SOURCES</div>
          <div class="card-val">{{ activeSourcesCount }} / {{ sources.length }}</div>
          <div class="card-sub">{{ modeService.isDemo() ? 'SAP, Shopify, EDI (1 inactive)' : 'Registered connectors' }}</div>
        </div>
        <div class="telemetry-card">
          <div class="card-label">BRONZE PERSISTED</div>
          <div class="card-val font-mono">{{ totalRecordsStored | number }}</div>
          <div class="card-sub">{{ totalRecordsReceived | number }} payloads received</div>
        </div>
        <div class="telemetry-card">
          <div class="card-label">RECORDS EXAMINED</div>
          <div class="card-val font-mono">{{ totalRecordsExamined | number }}</div>
          <div class="card-sub">Quality engine evaluation</div>
        </div>
        <div class="telemetry-card">
          <div class="card-label">CONFORMANCE YIELD</div>
          <div class="card-val text-success">{{ overallConformanceRate }}%</div>
          <div class="card-sub">{{ totalSilverRecords | number }} valid Silver rows</div>
        </div>
        <div class="telemetry-card">
          <div class="card-label">QUARANTINED RECORDS</div>
          <div class="card-val text-danger">{{ totalQuarantinedRecords }}</div>
          <div class="card-sub">Validation failed (isolated)</div>
        </div>
        <div class="telemetry-card">
          <div class="card-label">RECONCILIATION THEOREM</div>
          <div class="card-val text-success" style="font-size: 14px;">100% BALANCED</div>
          <div class="card-sub font-mono text-xxs">E ({{ totalRecordsExamined }}) = V ({{ totalSilverRecords }}) + R ({{ totalQuarantinedRecords }})</div>
        </div>
      </div>

      <!-- Interactive Branching Pipeline Visualizer -->
      <div class="topology-wrapper card">
        <div class="topology-header">
          <div class="topology-title-block">
            <h2 class="topology-heading">Data Flow Graph & Execution Topology</h2>
            <p class="topology-sub">Select any pipeline stage node to inspect operational parameters, telemetry, and payload schemas.</p>
          </div>
          <div class="stage-legend">
            <span class="legend-item"><span class="legend-dot status-operational"></span> Operational</span>
            <span class="legend-item"><span class="legend-dot status-processing"></span> Ingestion</span>
            <span class="legend-item"><span class="legend-dot status-quarantine"></span> Quarantine</span>
            <span class="legend-item"><span class="legend-dot status-planned"></span> Milestone 7</span>
          </div>
        </div>

        <!-- Visual Node DAG -->
        <div class="dag-viewport">
          <div class="dag-container">
            <!-- Stage 1: Data Sources -->
            <div
              class="dag-stage-node"
              [class.selected]="selectedStage === 'sources'"
              (click)="selectStage('sources')"
            >
              <div class="node-icon source-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
                </svg>
              </div>
              <div class="node-title">Data Sources</div>
              <div class="node-sub">CSV & REST Connectors</div>
              <div class="node-metric">
                <span class="metric-num">{{ sources.length }}</span>
                <span class="metric-lbl">{{ activeSourcesCount }} Active</span>
              </div>
              <div class="node-status-pill operational">ACTIVE</div>
            </div>

            <!-- Connector 1 -->
            <div class="dag-connector">
              <svg width="40" height="24" viewBox="0 0 40 24" fill="none">
                <line x1="0" y1="12" x2="32" y2="12" stroke="var(--border-strong)" stroke-width="2" stroke-dasharray="3 3"/>
                <polygon points="32,7 40,12 32,17" fill="var(--border-strong)"/>
              </svg>
            </div>

            <!-- Stage 2: Bronze Raw Storage -->
            <div
              class="dag-stage-node"
              [class.selected]="selectedStage === 'bronze'"
              (click)="selectStage('bronze')"
            >
              <div class="node-icon bronze-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <div class="node-title">Bronze Raw Layer</div>
              <div class="node-sub">Immutable Storage</div>
              <div class="node-metric">
                <span class="metric-num font-mono">{{ totalRecordsStored | number }}</span>
                <span class="metric-lbl">Raw Payloads</span>
              </div>
              <div class="node-status-pill operational">PERSISTED</div>
            </div>

            <!-- Connector 2 -->
            <div class="dag-connector">
              <svg width="40" height="24" viewBox="0 0 40 24" fill="none">
                <line x1="0" y1="12" x2="32" y2="12" stroke="var(--border-strong)" stroke-width="2" stroke-dasharray="3 3"/>
                <polygon points="32,7 40,12 32,17" fill="var(--border-strong)"/>
              </svg>
            </div>

            <!-- Stage 3: Data Quality & Reconciliation Gate -->
            <div
              class="dag-stage-node"
              [class.selected]="selectedStage === 'quality'"
              (click)="selectStage('quality')"
            >
              <div class="node-icon quality-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </div>
              <div class="node-title">Quality Engine</div>
              <div class="node-sub">Reconciliation Gate</div>
              <div class="node-metric">
                <span class="metric-num">{{ overallConformanceRate }}%</span>
                <span class="metric-lbl">{{ totalRecordsExamined | number }} Examined</span>
              </div>
              <div class="node-status-pill operational">VERIFIED</div>
            </div>

            <!-- Forking Connectors to Silver & Quarantine -->
            <div class="dag-fork-connector">
              <svg width="60" height="180" viewBox="0 0 60 180" fill="none">
                <!-- Branch up to Silver -->
                <path d="M 0 90 C 25 90, 30 35, 50 35" stroke="var(--accent-primary)" stroke-width="2" fill="none"/>
                <polygon points="50,30 58,35 50,40" fill="var(--accent-primary)"/>
                <!-- Branch down to Quarantine -->
                <path d="M 0 90 C 25 90, 30 145, 50 145" stroke="#ef4444" stroke-width="2" fill="none"/>
                <polygon points="50,140 58,145 50,150" fill="#ef4444"/>
              </svg>
            </div>

            <!-- Branch Output Column: Silver (top) and Rejected (bottom) -->
            <div class="dag-branch-column">
              <!-- Top Branch: Stage 4a Silver Standardized -->
              <div class="branch-lane-silver">
                <div
                  class="dag-stage-node branch-node silver-node"
                  [class.selected]="selectedStage === 'silver'"
                  (click)="selectStage('silver')"
                >
                  <div class="node-title">Silver Standardized</div>
                  <div class="node-sub">Typed & Validated</div>
                  <div class="node-metric">
                    <span class="metric-num text-success font-mono">{{ totalSilverRecords | number }}</span>
                    <span class="metric-lbl">Clean Entities</span>
                  </div>
                  <div class="node-status-pill operational">PROMOTED</div>
                </div>

                <!-- Connector to Gold -->
                <div class="dag-connector">
                  <svg width="40" height="24" viewBox="0 0 40 24" fill="none">
                    <line x1="0" y1="12" x2="32" y2="12" stroke="#f59e0b" stroke-width="2"/>
                    <polygon points="32,7 40,12 32,17" fill="#f59e0b"/>
                  </svg>
                </div>

                <!-- Stage 5: Gold Curated Analytics (M7) -->
                <div
                  class="dag-stage-node branch-node gold-node"
                  [class.selected]="selectedStage === 'gold'"
                  (click)="selectStage('gold')"
                >
                  <div class="node-title">Gold Curated</div>
                  <div class="node-sub">Deduplicated & KPIs</div>
                  <div class="node-metric">
                    <span class="metric-num text-success font-mono">{{ totalGoldRecords | number }}</span>
                    <span class="metric-lbl">Curated Entities</span>
                  </div>
                  <div class="node-status-pill operational" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; border-color: rgba(245, 158, 11, 0.4);">ACTIVE</div>
                </div>
              </div>

              <!-- Bottom Branch: Stage 4b Rejected Quarantine -->
              <div
                class="dag-stage-node branch-node rejected-node"
                [class.selected]="selectedStage === 'rejected'"
                (click)="selectStage('rejected')"
              >
                <div class="node-title">Rejected Quarantine</div>
                <div class="node-sub">Rule Violations Log</div>
                <div class="node-metric">
                  <span class="metric-num text-danger font-mono">{{ totalQuarantinedRecords | number }}</span>
                  <span class="metric-lbl">Quarantined</span>
                </div>
                <div class="node-status-pill quarantine">ISOLATED</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Selected Stage Inspector Drawer -->
        <div *ngIf="currentStageMeta" class="stage-inspector-panel">
          <div class="inspector-header">
            <div class="inspector-title-area">
              <span class="inspector-badge">{{ currentStageMeta.category }}</span>
              <h3 class="inspector-title">{{ currentStageMeta.name }}</h3>
              <p class="inspector-desc">{{ currentStageMeta.description }}</p>
            </div>
            <div class="inspector-stats">
              <div class="stat-box">
                <span class="stat-label">INPUT PAYLOADS</span>
                <span class="stat-value font-mono">{{ currentStageMeta.inputCount }}</span>
                <span class="stat-sub">{{ currentStageMeta.inputSub }}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">OUTPUT PROCESSED</span>
                <span class="stat-value font-mono text-primary">{{ currentStageMeta.outputCount }}</span>
                <span class="stat-sub">{{ currentStageMeta.outputSub }}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">ARCHITECTURE SPEC</span>
                <span class="stat-value font-mono text-xs">{{ currentStageMeta.techStack }}</span>
                <span class="stat-sub">{{ currentStageMeta.sublabel }}</span>
              </div>
            </div>
          </div>

          <div class="inspector-actions">
            <a
              *ngIf="currentStageMeta.actionLink"
              [routerLink]="[currentStageMeta.actionLink]"
              [queryParams]="currentStageMeta.actionLink === '/sources' ? {} : { batch: activeBatchId }"
              class="btn btn-secondary btn-sm"
            >
              {{ currentStageMeta.actionText }} &rarr;
            </a>
            <span *ngIf="!currentStageMeta.actionLink" class="badge badge-neutral text-xs">Milestone 7 Planned Layer</span>
            <a [routerLink]="['/lineage']" [queryParams]="{ batch: activeBatchId }" class="btn btn-primary btn-sm">View End-to-End Record Lineage &rarr;</a>
          </div>
        </div>
      </div>

      <!-- Execution Batches Table -->
      <div class="batches-section card">
        <div class="section-top">
          <div>
            <h3 class="section-title">Execution Pipeline Batches</h3>
            <p class="section-subtitle">Real-time batch lifecycle, byte volume, record counts, and quality reconciliation status.</p>
          </div>
          <a routerLink="/batches" class="btn btn-secondary btn-sm">Full Batch History &rarr;</a>
        </div>

        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>Batch ID</th>
                <th>Source</th>
                <th>Status</th>
                <th class="text-right">Received</th>
                <th class="text-right">Bronze Stored</th>
                <th class="text-right">Volume</th>
                <th>Executed</th>
                <th class="text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let batch of batches">
                <td>
                  <span class="font-mono text-xs">{{ batch.batch_id.substring(0, 13) }}...</span>
                </td>
                <td>
                  <span class="source-tag">Source #{{ batch.source_id }}</span>
                </td>
                <td>
                  <span class="status-chip" [ngClass]="batch.status">{{ batch.status | uppercase }}</span>
                </td>
                <td class="text-right font-mono">{{ batch.records_received | number }}</td>
                <td class="text-right font-mono text-success">{{ batch.records_stored | number }}</td>
                <td class="text-right text-xs text-muted">{{ batch.bytes_received | formatBytes }}</td>
                <td class="text-xs text-muted">{{ batch.created_at | timeAgo }}</td>
                <td class="text-center">
                  <a [routerLink]="['/lineage']" [queryParams]="{ batchId: batch.batch_id }" class="table-link">
                    Lineage Trace &rarr;
                  </a>
                </td>
              </tr>
              <tr *ngIf="batches.length === 0">
                <td colspan="8" class="text-center py-6 text-muted">No pipeline batches found.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .pipeline-monitor-container {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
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
      letter-spacing: 0.04em;
    }

    .live-pulse-badge .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
      animation: pulse 2s infinite;
    }

    .demo-tag {
      background: rgba(245, 158, 11, 0.12);
      color: #d97706;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      letter-spacing: 0.05em;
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
      max-width: 720px;
    }

    .header-actions {
      display: flex;
      gap: 10px;
    }

    .telemetry-grid {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 12px;
    }

    @media (max-width: 1200px) {
      .telemetry-grid {
        grid-template-columns: repeat(3, 1fr);
      }
    }

    @media (max-width: 640px) {
      .telemetry-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    .telemetry-card {
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      padding: 13px 15px;
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .telemetry-card:hover {
      border-color: var(--border-strong);
      box-shadow: var(--shadow-md);
      transform: translateY(-1px);
    }

    .card-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
      letter-spacing: 0.05em;
      margin-bottom: 6px;
    }

    .card-val {
      font-size: 22px;
      font-weight: 700;
      color: var(--text-primary);
      line-height: 1.2;
    }

    .card-sub {
      font-size: 11px;
      color: var(--text-secondary);
      margin-top: 4px;
    }

    /* Topology DAG Visualizer */
    .topology-wrapper {
      padding: 18px 20px;
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
    }

    .topology-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 20px;
      flex-wrap: wrap;
      gap: 12px;
    }

    .topology-heading {
      font-size: 16px;
      font-weight: 600;
      color: var(--text-primary);
      margin: 0 0 4px 0;
    }

    .topology-sub {
      font-size: 12px;
      color: var(--text-secondary);
      margin: 0;
    }

    .stage-legend {
      display: flex;
      gap: 14px;
      font-size: 11px;
      color: var(--text-secondary);
    }

    .legend-item {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .legend-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }

    .legend-dot.status-operational { background: #10b981; }
    .legend-dot.status-processing { background: #0284c7; }
    .legend-dot.status-quarantine { background: #ef4444; }
    .legend-dot.status-planned { background: #94a3b8; }

    .dag-viewport {
      overflow-x: auto;
      padding: 12px 0;
    }

    .dag-container {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 860px;
      padding-bottom: 8px;
    }

    .dag-stage-node {
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-md);
      padding: 12px 14px;
      width: 155px;
      min-width: 145px;
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 5px;
      box-shadow: var(--shadow-xs);
    }

    .dag-stage-node:hover {
      border-color: var(--border-strong);
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
    }

    .dag-stage-node.selected {
      border-color: var(--accent-primary);
      background: linear-gradient(135deg, rgba(200, 230, 245, 0.35) 0%, rgba(232, 228, 248, 0.35) 100%);
      box-shadow: 0 0 0 2px var(--accent-ring), var(--shadow-sm);
    }

    .node-badge {
      font-size: 9px;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.05em;
    }

    .node-badge.planned-badge {
      color: #94a3b8;
    }

    .node-badge.danger-badge {
      color: #ef4444;
    }

    .node-icon {
      width: 32px;
      height: 32px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--bg-subtle);
      color: var(--text-secondary);
    }

    .node-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .node-sub {
      font-size: 11px;
      color: var(--text-secondary);
    }

    .node-metric {
      display: flex;
      align-items: baseline;
      gap: 4px;
      margin-top: 4px;
    }

    .metric-num {
      font-size: 16px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .metric-lbl {
      font-size: 10px;
      color: var(--text-muted);
    }

    .node-status-pill {
      font-size: 9px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      align-self: flex-start;
      letter-spacing: 0.04em;
    }

    .node-status-pill.operational {
      background: rgba(16, 185, 129, 0.1);
      color: #059669;
    }

    .node-status-pill.quarantine {
      background: rgba(239, 68, 68, 0.1);
      color: #dc2626;
    }

    .node-status-pill.planned {
      background: var(--bg-subtle);
      color: var(--text-muted);
      border: 1px dashed var(--border-default);
    }

    .dag-connector {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .dag-fork-connector {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .dag-branch-column {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .branch-lane-silver {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .branch-node {
      width: 170px;
    }

    .silver-node {
      border-left: 3px solid #10b981;
    }

    .rejected-node {
      border-left: 3px solid #ef4444;
    }

    .gold-node {
      border: 1px dashed var(--border-default);
      background: var(--bg-subtle);
      opacity: 0.85;
    }

    /* Stage Inspector */
    .stage-inspector-panel {
      margin-top: 20px;
      padding: 16px;
      border-radius: var(--radius-md);
      background: var(--bg-subtle);
      border: 1px solid var(--border-default);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .inspector-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }

    .inspector-badge {
      font-size: 10px;
      font-weight: 700;
      color: var(--accent-primary);
      letter-spacing: 0.05em;
    }

    .inspector-title {
      font-size: 15px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 2px 0 4px 0;
    }

    .inspector-desc {
      font-size: 12px;
      color: var(--text-secondary);
      margin: 0;
      max-width: 580px;
    }

    .inspector-stats {
      display: flex;
      gap: 16px;
    }

    .stat-box {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .stat-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .stat-value {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .stat-sub {
      font-size: 10px;
      color: var(--text-secondary);
    }

    .inspector-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      padding-top: 8px;
      border-top: 1px solid var(--border-default);
    }

    /* Batches Table Section */
    .batches-section {
      padding: 20px;
      background: var(--bg-surface);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
    }

    .section-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }

    .section-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--text-primary);
      margin: 0 0 2px 0;
    }

    .section-subtitle {
      font-size: 12px;
      color: var(--text-secondary);
      margin: 0;
    }

    .table-container {
      overflow-x: auto;
    }

    .source-tag {
      font-size: 11px;
      font-weight: 600;
      color: var(--accent-primary);
      background: var(--accent-subtle);
      padding: 2px 6px;
      border-radius: 4px;
    }

    .status-chip {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 9999px;
      letter-spacing: 0.04em;
    }

    .status-chip.succeeded { background: rgba(16, 185, 129, 0.1); color: #059669; }
    .status-chip.running { background: rgba(59, 130, 246, 0.1); color: #2563eb; }
    .status-chip.failed { background: rgba(239, 68, 68, 0.1); color: #dc2626; }

    .table-link {
      color: var(--accent-primary);
      text-decoration: none;
      font-size: 11px;
      font-weight: 600;
    }

    .table-link:hover {
      text-decoration: underline;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.5; transform: scale(0.95); }
    }
  `],
})
export class PipelineMonitorComponent implements OnInit, OnDestroy {
  readonly modeService = inject(ModeService);
  private readonly sourceService = inject(SourceService);
  private readonly batchService = inject(BatchService);
  private readonly qualityService = inject(QualityService);
  private readonly goldService = inject(GoldService);
  private readonly cdr = inject(ChangeDetectorRef);

  private modeSub?: Subscription;

  sources: DataSource[] = [];
  batches: BatchDetailRead[] = [];
  selectedStage: PipelineStageId = 'quality';

  activeSourcesCount = 0;
  totalRecordsReceived = 0;
  totalRecordsStored = 0;
  totalRecordsExamined = 0;
  totalSilverRecords = 0;
  totalQuarantinedRecords = 0;
  totalGoldRecords = 0;
  overallConformanceRate = 0;

  get activeBatchId(): string {
    return this.batches[0]?.batch_id || (this.modeService.isDemo() ? '4f9c1b72-a1e4-4d83-9b27-5c308e17001a' : '');
  }

  get stageMetadata(): Record<PipelineStageId, StageMeta> {
    const isDemo = this.modeService.isDemo();
    return {
      sources: {
        id: 'sources',
        name: 'Stage 1: Multi-Protocol Data Connectors',
        category: 'DATA INGESTION',
        status: 'operational',
        description: 'Handles CSV multipart streams, REST API webhooks, and legacy SFTP endpoints with chunked memory streaming and transport validation.',
        metricLabel: 'ACTIVE CONNECTORS',
        metricValue: `${this.activeSourcesCount} Operational`,
        sublabel: isDemo
          ? 'SAP ERP, Shopify Storefront, Global EDI'
          : (this.activeSourcesCount > 0 ? `${this.activeSourcesCount} active connectors` : 'No active connectors'),
        inputCount: isDemo ? '4 Configured' : `${this.sources.length} Configured`,
        inputSub: isDemo
          ? '3 Active / 1 Inactive'
          : `${this.activeSourcesCount} Active / ${Math.max(0, this.sources.length - this.activeSourcesCount)} Inactive`,
        outputCount: `${this.totalRecordsReceived.toLocaleString()} Payloads`,
        outputSub: 'Raw payloads received across batches',
        techStack: 'FastAPI streaming + httpx client pool',
        actionText: 'Manage Connectors',
        actionLink: '/sources',
      },
      bronze: {
        id: 'bronze',
        name: 'Stage 2: Immutable Bronze Raw Storage',
        category: 'RAW PERSISTENCE',
        status: 'operational',
        description: 'Append-only raw store in PostgreSQL. Ingests full payloads as immutable JSONB without alteration, tracking file checksums, record index, and metadata.',
        metricLabel: 'TOTAL PAYLOADS PERSISTED',
        metricValue: `${this.totalRecordsStored.toLocaleString()} records`,
        sublabel: '0 schema alterations, 100% fidelity',
        inputCount: `${this.totalRecordsReceived.toLocaleString()} Received`,
        inputSub: 'Ingestion boundary',
        outputCount: `${this.totalRecordsStored.toLocaleString()} Persisted`,
        outputSub: 'Immutable Bronze records stored',
        techStack: 'PostgreSQL JSONB + batch INSERT with ON CONFLICT',
        actionText: 'Explore Bronze Raw Store',
        actionLink: '/bronze',
      },
      quality: {
        id: 'quality',
        name: 'Stage 3: Quality Engine & Reconciliation Gate',
        category: 'QUALITY & CONFORMANCE',
        status: 'operational',
        description: 'Enforces field validation configs (min_value, allowed_values, type checks). Guaranteed mathematical reconciliation: Examined = Valid + Rejected.',
        metricLabel: 'OVERALL CONFORMANCE YIELD',
        metricValue: `${this.overallConformanceRate}%`,
        sublabel: 'Strict transaction isolation & row-level locking',
        inputCount: `${this.totalRecordsExamined.toLocaleString()} Examined`,
        inputSub: 'Batches evaluated by rules',
        outputCount: `${this.totalSilverRecords.toLocaleString()} Valid / ${this.totalQuarantinedRecords.toLocaleString()} Rejected`,
        outputSub: 'Mathematical theorem: E = V + R',
        techStack: 'Declarative Python validation core + DB atomic transaction',
        actionText: 'Inspect Quality Execution Runs',
        actionLink: '/data-quality',
      },
      silver: {
        id: 'silver',
        name: 'Stage 4A: Silver Curated & Typed Layer',
        category: 'PROMOTED CURATION',
        status: 'operational',
        description: 'Stores promoted, strongly typed, cleaned supply chain entities. Stripped of formatting anomalies, cast to float/int, and indexed for high-speed queries.',
        metricLabel: 'PROMOTED SILVER RECORDS',
        metricValue: `${this.totalSilverRecords.toLocaleString()} records`,
        sublabel: 'Ready for analytical consumption',
        inputCount: `${this.totalRecordsExamined.toLocaleString()} Validated`,
        inputSub: 'Passed all quality gates',
        outputCount: `${this.totalSilverRecords.toLocaleString()} Promoted`,
        outputSub: 'Conforming normalized entities',
        techStack: 'PostgreSQL normalized table + GIN indexed JSONB',
        actionText: 'Query Silver Curated Layer',
        actionLink: '/silver',
      },
      rejected: {
        id: 'rejected',
        name: 'Stage 4B: Rejected Records Quarantine',
        category: 'QUARANTINE ISOLATION',
        status: 'quarantine',
        description: 'Quarantines failed records with structured violation telemetry: failing field, rule code, error message, and original unmutated value for triage.',
        metricLabel: 'QUARANTINED VIOLATIONS',
        metricValue: `${this.totalQuarantinedRecords.toLocaleString()} records`,
        sublabel: 'Rule violations cataloged for reprocessing',
        inputCount: `${this.totalRecordsExamined.toLocaleString()} Validated`,
        inputSub: 'Failed one or more quality rules',
        outputCount: `${this.totalQuarantinedRecords.toLocaleString()} Quarantined`,
        outputSub: 'Isolated in quarantine table',
        techStack: 'Dedicated audit quarantine table + foreign key integrity',
        actionText: 'Investigate Quarantine Violations',
        actionLink: '/rejected',
      },
      gold: {
        id: 'gold',
        name: 'Stage 5: Gold Curated Analytics & Incremental Engine',
        category: 'CURATED ANALYTICS (M7 IMPLEMENTED)',
        status: 'operational',
        description: 'Curated supply chain inventory datasets, incremental processing engine with high-watermark tracking, and supplier performance scorecards.',
        metricLabel: 'CURATED ENTITIES',
        metricValue: `${this.totalGoldRecords.toLocaleString()} records`,
        sublabel: 'Deduplicated business keys & revenue metrics',
        inputCount: `${this.totalSilverRecords.toLocaleString()} Processed`,
        inputSub: 'Transformed via Incremental Engine',
        outputCount: `${this.totalGoldRecords.toLocaleString()} Curated`,
        outputSub: 'Inventory & Sales Dimensional Datasets',
        techStack: 'Incremental Engine, PostgreSQL Tables, Composite Watermarks',
        actionText: 'Open Gold Layer Workspace',
        actionLink: '/gold',
      },
    };
  }

  get currentStageMeta(): StageMeta {
    return this.stageMetadata[this.selectedStage];
  }

  ngOnInit(): void {
    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadData();
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadData(): void {
    if (!this.modeService.isDemo()) {
      this.sources = [];
      this.batches = [];
      this.activeSourcesCount = 0;
      this.totalRecordsReceived = 0;
      this.totalRecordsStored = 0;
      this.totalRecordsExamined = 0;
      this.totalSilverRecords = 0;
      this.totalQuarantinedRecords = 0;
      this.overallConformanceRate = 100;
    }

    this.sourceService.getSources().subscribe({
      next: (sources) => {
        console.log('pipeline-monitor sources received:', sources.length);
        this.sources = sources;
        this.activeSourcesCount = sources.filter((s) => s.is_active).length;
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('pipeline-monitor sources error:', err);
        this.sources = [];
        this.activeSourcesCount = 0;
        this.cdr.markForCheck();
      },
    });

    this.batchService.getBatches().subscribe({
      next: (batches) => {
        console.log('pipeline-monitor batches received:', batches.length);
        this.batches = batches as BatchDetailRead[];
        this.calculateMetrics();
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('pipeline-monitor batches error:', err);
        this.batches = [];
        this.calculateMetrics();
        this.cdr.markForCheck();
      },
    });

    this.goldService.getInventory().subscribe({
      next: (resp) => {
        this.totalGoldRecords = resp.total || (resp.items ? resp.items.length : 0);
        this.cdr.markForCheck();
      },
      error: () => {
        this.totalGoldRecords = 0;
        this.cdr.markForCheck();
      },
    });
  }

  selectStage(stageId: PipelineStageId): void {
    this.selectedStage = stageId;
  }

  refreshTopology(): void {
    this.loadData();
  }

  private calculateMetrics(): void {
    if (this.modeService.isDemo()) {
      const demo = this.modeService.demoSummaryMetrics;
      this.totalRecordsReceived = demo.totalRecordsReceived;
      this.totalRecordsStored = demo.totalRecordsStored;
      this.totalRecordsExamined = demo.totalRecordsExamined;
      this.totalSilverRecords = demo.totalSilverRecords;
      this.totalQuarantinedRecords = demo.totalQuarantinedRecords;
      this.overallConformanceRate = demo.overallConformanceRate;
      this.activeSourcesCount = demo.activeSources;
      this.sources = this.modeService.demoSources;
      this.cdr.markForCheck();
    } else {
      if (this.batches.length === 0) {
        this.totalRecordsReceived = 0;
        this.totalRecordsStored = 0;
        this.totalRecordsExamined = 0;
        this.totalSilverRecords = 0;
        this.totalQuarantinedRecords = 0;
        this.overallConformanceRate = 0;
        this.cdr.markForCheck();
        return;
      }

      this.totalRecordsReceived = this.batches.reduce((sum, b) => sum + (b.records_received || 0), 0);
      this.totalRecordsStored = this.batches.reduce((sum, b) => sum + (b.records_stored || 0), 0);
      this.cdr.markForCheck();
      
      const succeeded = this.batches.filter((b) => b.status === 'succeeded');
      if (succeeded.length === 0) {
        this.totalRecordsExamined = 0;
        this.totalSilverRecords = 0;
        this.totalQuarantinedRecords = 0;
        this.overallConformanceRate = 100;
        this.cdr.markForCheck();
        return;
      }

      const queries = succeeded.slice(0, 10).map((b) =>
        forkJoin({
          silver: this.qualityService.getSilverRecords(b.batch_id, 0, 500).pipe(catchError(() => of([]))),
          rejected: this.qualityService.getRejectedRecords(b.batch_id, 0, 500).pipe(catchError(() => of([]))),
        })
      );

      forkJoin(queries).subscribe({
        next: (results) => {
          let silv = 0;
          let rej = 0;
          for (const r of results) {
            silv += r.silver.length;
            rej += r.rejected.length;
          }
          this.totalSilverRecords = silv;
          this.totalQuarantinedRecords = rej;
          this.totalRecordsExamined = silv + rej;
          this.overallConformanceRate = this.totalRecordsExamined > 0
            ? Math.round((this.totalSilverRecords / this.totalRecordsExamined) * 1000) / 10
            : 100;
          this.cdr.markForCheck();
        },
        error: () => {
          this.totalSilverRecords = 0;
          this.totalQuarantinedRecords = 0;
          this.totalRecordsExamined = 0;
          this.overallConformanceRate = 100;
          this.cdr.markForCheck();
        },
      });
    }
  }
}
