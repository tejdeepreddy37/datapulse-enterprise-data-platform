import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { forkJoin, of, Subscription } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SourceService } from '../../core/services/source.service';
import { BatchService } from '../../core/services/batch.service';
import { HealthService } from '../../core/services/health.service';
import { QualityService } from '../../core/services/quality.service';
import { ModeService } from '../../core/services/mode.service';
import { DataSource, ValidationConfig } from '../../core/models/source.model';
import { BatchRead, BatchDetailRead } from '../../core/models/batch.model';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { FormatBytesPipe } from '../../shared/pipes/format-bytes.pipe';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

type ActivityTab = 'batches' | 'sources' | 'quality';

interface BatchRowData {
  batch_id: string;
  source_id: number;
  source_name: string;
  source_type: string;
  status: string;
  records_received: number;
  records_stored: number;
  examined: number | null;
  silver: number | null;
  rejected: number | null;
  started_str: string;
  duration_str: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    TimeAgoPipe,
  ],
  template: `
    <div class="dashboard-page">
      <!-- Section: Page Header with Date Filter and Action -->
      <div class="dashboard-header">
        <div class="header-titles">
          <h1 class="page-title">Operations Overview & Telemetry</h1>
          <p class="page-subtitle">
            Enterprise Data Integration & Quality Platform. Monitor pipeline throughput, trace Bronze raw storage, and track validation into Silver and quarantine partitions.
          </p>
        </div>
        <div class="header-controls">
          <div class="date-dropdown-btn">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
            <span>Last 7 Days</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </div>
          <a routerLink="/ingestion" class="btn btn-primary btn-sm flex items-center gap-1.5">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            <span>+ Ingest Stream</span>
          </a>
        </div>
      </div>

      <!-- Database Offline Notice (Live Mode only) -->
      <div *ngIf="!modeService.isDemo() && isDbUnavailable()" class="alert alert-warning mb-4">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="alert-icon">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <div class="alert-content">
          <strong>Database Notice: PostgreSQL is currently offline in Live Mode.</strong>
          <p class="mt-1 text-xs">
            The FastAPI application core is running, but persistent database connectivity is offline.
            Switch to <strong>DEMO MODE</strong> in the header to explore complete supply chain telemetry and interactive topologies.
          </p>
        </div>
      </div>

      <!-- Loading State -->
      <app-loading-spinner *ngIf="isLoading()" message="Synchronizing platform telemetry..."></app-loading-spinner>

      <div *ngIf="!isLoading()" class="dashboard-content">
        <!-- ROW 1: 6 KPI Cards in Single Row -->
        <div class="kpi-grid">
          <!-- KPI 1: Sources -->
          <div class="kpi-card">
            <div class="kpi-top">
              <div class="kpi-icon-wrap icon-blue">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
                </svg>
              </div>
              <span class="kpi-label">Sources</span>
            </div>
            <div class="kpi-value">{{ totalSourcesCount() }}</div>
            <div class="kpi-subtext text-success font-medium">{{ activeSourcesCount() }} Active</div>
          </div>

          <!-- KPI 2: Batches -->
          <div class="kpi-card">
            <div class="kpi-top">
              <div class="kpi-icon-wrap icon-purple">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <span class="kpi-label">Batches</span>
            </div>
            <div class="kpi-value">{{ totalBatchesCount() }}</div>
            <div class="kpi-subtext text-success font-medium">{{ succeededBatchesCount() }} Succeeded</div>
          </div>

          <!-- KPI 3: Records Received -->
          <div class="kpi-card">
            <div class="kpi-top">
              <div class="kpi-icon-wrap icon-indigo">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                  <polyline points="10 9 9 9 8 9"></polyline>
                </svg>
              </div>
              <span class="kpi-label">Records Received</span>
            </div>
            <div class="kpi-value flex items-baseline gap-1.5">
              <span>{{ totalRecordsReceived() | number }}</span>
              <span class="kpi-pill-badge bg-success-subtle text-success">↑ +0%</span>
            </div>
            <div class="kpi-subtext text-muted">Total ingestion payloads</div>
          </div>

          <!-- KPI 4: Bronze Stored -->
          <div class="kpi-card">
            <div class="kpi-top">
              <div class="kpi-icon-wrap icon-cyan">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                  <line x1="8" y1="21" x2="16" y2="21"></line>
                  <line x1="12" y1="17" x2="12" y2="21"></line>
                </svg>
              </div>
              <span class="kpi-label">Bronze Stored</span>
            </div>
            <div class="kpi-value">{{ totalRecordsStored() | number }}</div>
            <div class="kpi-subtext text-muted">{{ bronzePctReceived() }}% of received</div>
          </div>

          <!-- KPI 5: Silver (Valid) -->
          <div class="kpi-card">
            <div class="kpi-top">
              <div class="kpi-icon-wrap icon-emerald">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </div>
              <span class="kpi-label">Silver (Valid)</span>
            </div>
            <div class="kpi-value text-success">{{ totalSilverRecords() | number }}</div>
            <div class="kpi-subtext text-muted">{{ qualityYieldPct() }}% of examined</div>
          </div>

          <!-- KPI 6: Rejected -->
          <div class="kpi-card">
            <div class="kpi-top">
              <div class="kpi-icon-wrap icon-red">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                  <line x1="12" y1="9" x2="12" y2="13"></line>
                  <line x1="12" y1="17" x2="12.01" y2="17"></line>
                </svg>
              </div>
              <span class="kpi-label">Rejected</span>
            </div>
            <div class="kpi-value text-danger">{{ totalRejectedRecords() | number }}</div>
            <div class="kpi-subtext text-muted">{{ rejectedPctExamined() }}% of examined</div>
          </div>
        </div>

        <!-- ROW 2: Pipeline Architecture & Processing Flow -->
        <div class="card flow-card">
          <div class="card-header border-b border-default pb-3 mb-4">
            <div>
              <h2 class="card-title text-base font-bold text-primary">Pipeline Architecture & Processing Flow</h2>
              <p class="text-xs text-muted mt-0.5">
                Data flows through Bronze immutability, enters the Quality Reconciliation Gate, and branches into Silver or Quarantine.
              </p>
            </div>
            <a routerLink="/pipeline" class="text-xs font-semibold text-accent hover:underline flex items-center gap-1">
              <span>View Pipeline Monitor</span>
              <span>&rarr;</span>
            </a>
          </div>

          <div class="dag-container">
            <!-- Data Sources -->
            <div class="dag-node node-sources">
              <div class="node-icon-circle icon-sources">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
                </svg>
              </div>
              <div class="node-heading">Data Sources</div>
              <div class="node-metric">{{ totalSourcesCount() }} Connectors</div>
              <div class="node-meta">CSV & REST</div>
              <div class="node-status-pill pill-green">{{ activeSourcesCount() }} Active</div>
            </div>

            <!-- Arrow 1 -> 2 -->
            <div class="dag-arrow-h">
              <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
                <line x1="2" y1="12" x2="22" y2="12" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"></line>
                <polygon points="20,7 27,12 20,17" fill="#94a3b8"></polygon>
              </svg>
            </div>

            <!-- Bronze Layer -->
            <div class="dag-node node-bronze">
              <div class="node-icon-circle icon-bronze">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <div class="node-heading">Bronze Layer</div>
              <div class="node-metric">{{ totalRecordsStored() | number }} Records</div>
              <div class="node-meta">Raw &bull; Immutable</div>
              <div class="node-status-pill pill-blue">PERSISTED</div>
            </div>

            <!-- Arrow 2 -> 3 -->
            <div class="dag-arrow-h">
              <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
                <line x1="2" y1="12" x2="22" y2="12" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"></line>
                <polygon points="20,7 27,12 20,17" fill="#94a3b8"></polygon>
              </svg>
            </div>

            <!-- Quality Gate -->
            <div class="dag-node node-quality">
              <div class="node-icon-circle icon-quality">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                  <polyline points="9 12 11 14 15 10"></polyline>
                </svg>
              </div>
              <div class="node-heading">Quality Gate</div>
              <div class="node-metric">{{ totalExaminedRecords() | number }} Examined</div>
              <div class="node-meta font-mono">E = V + R</div>
              <div class="node-status-pill pill-purple">{{ qualityYieldPct() }}% Yield</div>
            </div>

            <!-- Forking Arrows (Curved SVGs) -->
            <div class="dag-fork-svg">
              <svg width="44" height="180" viewBox="0 0 44 180" fill="none">
                <!-- Top branch to Silver -->
                <path d="M 2 90 C 18 90, 24 45, 38 45" stroke="#10b981" stroke-width="2" fill="none" stroke-linecap="round"/>
                <polygon points="36,40 43,45 36,50" fill="#10b981"/>
                <!-- Bottom branch to Quarantine -->
                <path d="M 2 90 C 18 90, 24 135, 38 135" stroke="#ef4444" stroke-width="2" fill="none" stroke-linecap="round"/>
                <polygon points="36,130 43,135 36,140" fill="#ef4444"/>
              </svg>
            </div>

            <!-- Branch Output Lanes -->
            <div class="dag-branch-lanes">
              <!-- Top Lane: Silver -> Gold -->
              <div class="dag-top-lane">
                <!-- Silver Layer -->
                <div class="dag-node node-silver">
                  <div class="node-icon-circle icon-silver">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </div>
                  <div class="node-heading">Silver Layer</div>
                  <div class="node-metric text-success">{{ totalSilverRecords() | number }} Records</div>
                  <div class="node-meta">Standardized & Typed</div>
                  <div class="node-status-pill pill-green">PROMOTED</div>
                </div>

                <!-- Arrow 4A -> 5 -->
                <div class="dag-arrow-h">
                  <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
                    <line x1="2" y1="12" x2="22" y2="12" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"></line>
                    <polygon points="20,7 27,12 20,17" fill="#94a3b8"></polygon>
                  </svg>
                </div>

                <!-- Gold Layer (M7) -->
                <div class="dag-node node-gold">
                  <div class="node-icon-circle icon-gold">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                    </svg>
                  </div>
                  <div class="node-heading">Gold Layer (M7)</div>
                  <div class="node-metric">Curated KPIs</div>
                  <div class="node-meta">Dedup & Watermarks</div>
                  <div class="node-status-pill pill-green">ACTIVE</div>
                </div>
              </div>

              <!-- Bottom Lane: Rejected Quarantine -->
              <div class="dag-node node-rejected">
                <div class="node-icon-circle icon-rejected">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                    <line x1="12" y1="9" x2="12" y2="13"></line>
                    <line x1="12" y1="17" x2="12.01" y2="17"></line>
                  </svg>
                </div>
                <div class="node-heading">Rejected (Quarantine)</div>
                <div class="node-metric text-danger">{{ totalRejectedRecords() | number }} Records</div>
                <div class="node-meta">Validation Failures</div>
                <div class="node-status-pill pill-red">ISOLATED</div>
              </div>
            </div>
          </div>
        </div>

        <!-- ROW 3: 4 Analytics Cards in 4-Column Grid -->
        <div class="analytics-row">
          <!-- Card 1: Ingestion Volume by Batch -->
          <!-- Card 1: Ingestion Volume by Batch -->
          <div class="card analytics-tile">
            <div class="tile-header">
              <span class="tile-title">Ingestion Volume by Batch</span>
              <span class="tile-badge font-mono">{{ totalRecordsStored() | number }} Raw Records</span>
            </div>
            
            <div class="chart-vertical-bars" *ngIf="batchVolumeStats().length > 0">
              <!-- Y-Axis labels -->
              <div class="vbars-yaxis font-mono">
                <span>{{ maxYAxis() | number }}</span>
                <span>{{ (maxYAxis() * 0.72) | number:'1.0-0' }}</span>
                <span>{{ (maxYAxis() * 0.48) | number:'1.0-0' }}</span>
                <span>{{ (maxYAxis() * 0.24) | number:'1.0-0' }}</span>
                <span>0</span>
              </div>
              <!-- Bars container -->
              <div class="vbars-area">
                <div class="vbar-col" *ngFor="let b of batchVolumeStats()">
                  <div class="vbar-tooltip font-mono">{{ b.count | number }}</div>
                  <div class="vbar-track">
                    <div 
                      class="vbar-fill"
                      [style.height.%]="maxYAxis() > 0 ? (b.count / maxYAxis()) * 100 : 0"
                      [ngClass]="b.statusClass"
                    ></div>
                  </div>
                  <div class="vbar-label font-mono">{{ b.label }}</div>
                </div>
              </div>
            </div>
            <div class="text-xs text-muted py-8 text-center" *ngIf="batchVolumeStats().length === 0">
              No batch ingestion volume recorded.
            </div>
          </div>

          <!-- Card 2: Batch Execution Status (Donut) -->
          <div class="card analytics-tile">
            <div class="tile-header">
              <span class="tile-title">Batch Execution Status</span>
              <span class="tile-badge font-mono">{{ totalBatchesCount() }} Total Batches</span>
            </div>

            <div class="donut-card-body">
              <div class="donut-chart-container">
                <svg viewBox="0 0 100 100" class="donut-svg">
                  <!-- Background circle -->
                  <circle cx="50" cy="50" r="38" fill="none" stroke="#f1f5f9" stroke-width="12"></circle>
                  <ng-container *ngIf="totalBatchesCount() > 0">
                    <!-- Succeeded arc -->
                    <circle 
                      cx="50" cy="50" r="38" fill="none" stroke="#16a34a" stroke-width="12"
                      [attr.stroke-dasharray]="succeededArcLength() + ' 238.76'"
                      [attr.stroke-dashoffset]="0"
                      transform="rotate(-90 50 50)"
                    ></circle>
                    <!-- Running arc -->
                    <circle 
                      cx="50" cy="50" r="38" fill="none" stroke="#f59e0b" stroke-width="12"
                      [attr.stroke-dasharray]="runningArcLength() + ' 238.76'"
                      [attr.stroke-dashoffset]="'-' + succeededArcLength()"
                      transform="rotate(-90 50 50)"
                    ></circle>
                    <!-- Failed arc -->
                    <circle 
                      cx="50" cy="50" r="38" fill="none" stroke="#ef4444" stroke-width="12"
                      [attr.stroke-dasharray]="failedArcLength() + ' 238.76'"
                      [attr.stroke-dashoffset]="'-' + (succeededArcLength() + runningArcLength())"
                      transform="rotate(-90 50 50)"
                    ></circle>
                  </ng-container>
                  <!-- Center text -->
                  <text x="50" y="47" text-anchor="middle" font-size="20" font-weight="700" fill="var(--text-primary)">
                    {{ totalBatchesCount() }}
                  </text>
                  <text x="50" y="62" text-anchor="middle" font-size="9" fill="var(--text-muted)">
                    Batches
                  </text>
                </svg>
              </div>

              <!-- Legend -->
              <div class="donut-legend" *ngIf="totalBatchesCount() > 0">
                <div class="donut-legend-item">
                  <span class="legend-color-dot bg-success"></span>
                  <span class="legend-text">Succeeded:</span>
                  <span class="legend-metric font-mono">{{ succeededBatchesCount() }} ({{ succeededBatchPct() }}%)</span>
                </div>
                <div class="donut-legend-item">
                  <span class="legend-color-dot bg-warning"></span>
                  <span class="legend-text">In-Flight / Running:</span>
                  <span class="legend-metric font-mono">{{ runningBatchesCount() }} ({{ runningBatchPct() }}%)</span>
                </div>
                <div class="donut-legend-item">
                  <span class="legend-color-dot bg-danger"></span>
                  <span class="legend-text">Failed / Timeout:</span>
                  <span class="legend-metric font-mono">{{ failedBatchesCount() }} ({{ failedBatchPct() }}%)</span>
                </div>
              </div>
              <div class="text-xs text-muted py-4 text-center" *ngIf="totalBatchesCount() === 0">
                No batch execution history recorded.
              </div>

              <!-- Footer Availability Callout -->
              <div class="tile-footer-pill" [ngClass]="totalBatchesCount() > 0 ? 'bg-success-subtle border-success-subtle' : 'bg-subtle'">
                <svg *ngIf="totalBatchesCount() > 0" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
                <span class="text-xs text-muted">Pipeline Availability:</span>
                <span class="text-xs font-mono font-bold text-success ml-auto">{{ pipelineAvailability() }}</span>
              </div>
            </div>
          </div>

          <!-- Card 3: Medallion Partitioning (Donut) -->
          <div class="card analytics-tile">
            <div class="tile-header">
              <span class="tile-title">Medallion Partitioning</span>
              <span class="tile-badge font-mono text-success">{{ qualityYieldPct() }}% Yield</span>
            </div>

            <div class="donut-card-body">
              <div class="donut-chart-container">
                <svg viewBox="0 0 100 100" class="donut-svg">
                  <!-- Background circle -->
                  <circle cx="50" cy="50" r="38" fill="none" stroke="#f1f5f9" stroke-width="12"></circle>
                  <ng-container *ngIf="totalExaminedRecords() > 0">
                    <!-- Silver Valid -->
                    <circle 
                      cx="50" cy="50" r="38" fill="none" stroke="#16a34a" stroke-width="12"
                      [attr.stroke-dasharray]="silverArcLength() + ' 238.76'"
                      [attr.stroke-dashoffset]="0"
                      transform="rotate(-90 50 50)"
                    ></circle>
                    <!-- Quarantined -->
                    <circle 
                      cx="50" cy="50" r="38" fill="none" stroke="#ef4444" stroke-width="12"
                      [attr.stroke-dasharray]="quarantineArcLength() + ' 238.76'"
                      [attr.stroke-dashoffset]="'-' + silverArcLength()"
                      transform="rotate(-90 50 50)"
                    ></circle>
                  </ng-container>
                  <!-- Center text -->
                  <text x="50" y="47" text-anchor="middle" font-size="18" font-weight="700" fill="var(--text-primary)">
                    {{ totalExaminedRecords() | number }}
                  </text>
                  <text x="50" y="62" text-anchor="middle" font-size="9" fill="var(--text-muted)">
                    Examined
                  </text>
                </svg>
              </div>

              <!-- Legend -->
              <div class="donut-legend" *ngIf="totalExaminedRecords() > 0">
                <div class="donut-legend-item">
                  <span class="legend-color-dot bg-success"></span>
                  <span class="legend-text">Silver Standardized:</span>
                  <span class="legend-metric font-mono text-success">{{ totalSilverRecords() | number }} rows ({{ silverYieldPct() }}%)</span>
                </div>
                <div class="donut-legend-item">
                  <span class="legend-color-dot bg-danger"></span>
                  <span class="legend-text">Quarantine Partition:</span>
                  <span class="legend-metric font-mono text-danger">{{ totalRejectedRecords() | number }} rows ({{ quarantinePct() }}%)</span>
                </div>
              </div>
              <div class="text-xs text-muted py-4 text-center" *ngIf="totalExaminedRecords() === 0">
                No evaluated records partitioned yet.
              </div>

              <!-- Footer Reconciled Theorem Callout -->
              <div class="tile-footer-pill bg-success-subtle border-success-subtle" *ngIf="totalExaminedRecords() > 0">
                <span class="reconciled-pill-badge">✔ Reconciled</span>
                <span class="text-xs font-mono font-medium text-emerald-800 truncate">
                  {{ totalExaminedRecords() | number }} = {{ totalSilverRecords() | number }} + {{ totalRejectedRecords() | number }}
                </span>
              </div>
              <div class="tile-footer-pill bg-subtle" *ngIf="totalExaminedRecords() === 0">
                <span class="text-xs font-mono text-muted">Awaiting Quality Engine Execution</span>
              </div>
            </div>
          </div>

          <!-- Card 4: Top Rejection Violations -->
          <div class="card analytics-tile">
            <div class="tile-header">
              <span class="tile-title">Top Rejection Violations</span>
              <span class="tile-badge font-mono" [ngClass]="totalRejectedRecords() > 0 ? 'text-danger' : 'text-muted'">
                {{ totalRejectedRecords() }} {{ totalRejectedRecords() === 1 ? 'Failure' : 'Failures' }}
              </span>
            </div>

            <div class="rejection-list" *ngIf="rejectionReasonStats().length > 0">
              <div class="rejection-item" *ngFor="let r of rejectionReasonStats()">
                <div class="rejection-header font-mono">
                  <span class="field-name">{{ r.field }}</span>
                  <span class="rule-name">[{{ r.rule }}]</span>
                  <span class="violation-count text-danger">{{ r.count }}</span>
                </div>
                <div class="rejection-track">
                  <div class="rejection-fill" [style.width.%]="maxViolationCount() > 0 ? (r.count / maxViolationCount()) * 100 : 0"></div>
                </div>
              </div>
            </div>
            <div class="text-xs text-muted py-8 text-center" *ngIf="rejectionReasonStats().length === 0">
              No quarantine violations recorded. All evaluated records conforming.
            </div>
          </div>
        </div>

        <!-- ROW 4: Recent Pipeline Runs Table -->
        <div class="card runs-card">
          <div class="card-header border-b border-default pb-3 mb-2 flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <div class="table-icon-circle">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
              </div>
              <div>
                <h2 class="card-title text-base font-bold text-primary">Recent Pipeline Runs</h2>
                <p class="text-xs text-muted">Latest batch ingestion jobs and execution telemetry across all connectors</p>
              </div>
            </div>
            
            <div class="flex items-center gap-3">
              <!-- Tab Switcher -->
              <div class="tab-btn-group">
                <button 
                  class="tab-pill" 
                  [class.active]="activeTab === 'batches'" 
                  (click)="activeTab = 'batches'"
                >
                  Runs ({{ batchTableRows().length }})
                </button>
                <button 
                  class="tab-pill" 
                  [class.active]="activeTab === 'sources'" 
                  (click)="activeTab = 'sources'"
                >
                  Sources ({{ sources().length }})
                </button>
              </div>

              <a routerLink="/batches" class="text-xs font-semibold text-accent hover:underline flex items-center gap-1">
                <span>View All Batches</span>
                <span>&rarr;</span>
              </a>
            </div>
          </div>

          <!-- View: Batches Table -->
          <div *ngIf="activeTab === 'batches'" class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th>BATCH ID</th>
                  <th>SOURCE</th>
                  <th>STATUS</th>
                  <th class="text-right">RECEIVED</th>
                  <th class="text-right">BRONZE STORED</th>
                  <th class="text-right">EXAMINED</th>
                  <th class="text-right">SILVER</th>
                  <th class="text-right">REJECTED</th>
                  <th>STARTED</th>
                  <th>DURATION</th>
                  <th class="text-right" style="min-width: 140px;">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let b of batchTableRows()">
                  <td>
                    <span class="font-mono text-xs font-medium text-slate-800">
                      {{ b.batch_id.substring(0, 8) }}...
                    </span>
                  </td>
                  <td>
                    <div class="flex items-center gap-2">
                      <div class="source-circle-icon" [ngClass]="getSourceColorClass(b.source_type)">
                        <svg *ngIf="b.source_type === 'csv'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                          <polyline points="14 2 14 8 20 8"></polyline>
                        </svg>
                        <svg *ngIf="b.source_type !== 'csv'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <polyline points="16 18 22 12 16 6"></polyline>
                          <polyline points="8 6 2 12 8 18"></polyline>
                        </svg>
                      </div>
                      <span class="font-medium text-xs text-primary">{{ b.source_name }}</span>
                    </div>
                  </td>
                  <td>
                    <app-status-badge [status]="b.status"></app-status-badge>
                  </td>
                  <td class="text-right font-mono text-xs font-medium">{{ b.records_received | number }}</td>
                  <td class="text-right font-mono text-xs font-semibold text-primary">{{ b.records_stored | number }}</td>
                  <td class="text-right font-mono text-xs">
                    <span *ngIf="b.examined !== null">{{ b.examined | number }}</span>
                    <span *ngIf="b.examined === null" class="text-muted">—</span>
                  </td>
                  <td class="text-right font-mono text-xs text-success font-medium">
                    <span *ngIf="b.silver !== null">{{ b.silver | number }}</span>
                    <span *ngIf="b.silver === null" class="text-muted">—</span>
                  </td>
                  <td class="text-right font-mono text-xs text-danger font-medium">
                    <span *ngIf="b.rejected !== null">{{ b.rejected | number }}</span>
                    <span *ngIf="b.rejected === null" class="text-muted">—</span>
                  </td>
                  <td class="text-xs text-muted">{{ b.started_str }}</td>
                  <td class="text-xs font-mono text-muted">{{ b.duration_str }}</td>
                  <td class="text-right" style="min-width: 140px;">
                    <div class="flex items-center justify-end gap-1.5" style="white-space: nowrap;">
                      <a [routerLink]="['/batches']" [queryParams]="{ batchId: b.batch_id }" class="btn btn-outline btn-xs">
                        View
                      </a>
                      <a [routerLink]="['/lineage']" [queryParams]="{ batchId: b.batch_id }" class="btn btn-primary btn-xs flex items-center gap-1">
                        <span>Trace</span>
                        <span>&rarr;</span>
                      </a>
                    </div>
                  </td>
                </tr>
                <tr *ngIf="batchTableRows().length === 0">
                  <td colspan="11" class="text-center py-6 text-muted">No pipeline runs recorded yet.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- View: Sources Table -->
          <div *ngIf="activeTab === 'sources'" class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th>SOURCE ID</th>
                  <th>CONNECTOR NAME</th>
                  <th>TYPE</th>
                  <th>STATUS</th>
                  <th>SCHEMA RULES</th>
                  <th>REGISTERED</th>
                  <th class="text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let s of sources()">
                  <td class="font-mono text-xs text-muted">#{{ s.id }}</td>
                  <td class="font-semibold text-xs text-primary">{{ s.name }}</td>
                  <td>
                    <span class="badge badge-subtle font-mono text-xxs">{{ s.source_type | uppercase }}</span>
                  </td>
                  <td>
                    <span class="badge" [ngClass]="s.is_active ? 'badge-success' : 'badge-subtle'">
                      {{ s.is_active ? 'ACTIVE' : 'INACTIVE' }}
                    </span>
                  </td>
                  <td>
                    <span class="text-xs font-mono text-muted" *ngIf="s.validation_config">
                      v{{ s.validation_config.version }} ({{ getFieldsCount(s.validation_config) }} rules)
                    </span>
                    <span class="text-xs text-muted" *ngIf="!s.validation_config">No validation schema</span>
                  </td>
                  <td class="text-xs text-muted">{{ s.created_at | timeAgo }}</td>
                  <td class="text-right">
                    <a routerLink="/sources" class="btn btn-outline btn-xs">Configure &rarr;</a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .dashboard-page {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .dashboard-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }

    .header-titles {
      max-width: 820px;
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
      line-height: 1.45;
      margin: 0;
    }

    .header-controls {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .date-dropdown-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 14px;
      background: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-sm);
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-primary);
      cursor: pointer;
      box-shadow: var(--shadow-xs);
      transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .date-dropdown-btn:hover {
      background: var(--bg-hover);
      border-color: var(--border-strong);
      color: var(--accent-primary);
      transform: translateY(-1px);
    }

    .dashboard-content {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    /* ROW 1: 6 KPI Cards */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 12px;
    }

    @media (max-width: 1200px) {
      .kpi-grid {
        grid-template-columns: repeat(3, 1fr);
      }
    }

    @media (max-width: 640px) {
      .kpi-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    .kpi-card {
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      padding: 13px 15px;
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 95px;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      position: relative;
    }

    .kpi-card:hover {
      border-color: var(--border-strong);
      box-shadow: var(--shadow-md);
      transform: translateY(-2px);
    }

    .kpi-top {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .kpi-icon-wrap {
      width: 30px;
      height: 30px;
      border-radius: var(--radius-sm);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: var(--shadow-xs);
    }

    .icon-blue { background: #E0F2FE; color: #0284c7; }
    .icon-purple { background: #F3E8FF; color: #7c3aed; }
    .icon-indigo { background: #EDE9FE; color: #6366f1; }
    .icon-cyan { background: #E0F7FA; color: #0284c7; }
    .icon-green { background: #E0F2FE; color: #0284c7; }
    .icon-emerald { background: #EEF2FF; color: #047857; }
    .icon-red { background: #FFE4E6; color: #dc2626; }

    .kpi-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .kpi-value {
      font-size: 26px;
      font-weight: 700;
      color: var(--text-primary);
      line-height: 1.15;
      margin-top: 4px;
      letter-spacing: -0.03em;
    }

    .kpi-pill-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: var(--radius-full);
    }

    .kpi-subtext {
      font-size: 11.5px;
      margin-top: 3px;
    }

    /* ROW 2: Pipeline Architecture DAG */
    .flow-card {
      padding: 16px 20px;
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
    }

    .dag-container {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 0;
      overflow-x: auto;
      gap: 10px;
    }

    .dag-node {
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-md);
      padding: 11px 13px;
      width: 155px;
      min-width: 145px;
      box-shadow: var(--shadow-xs);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      position: relative;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .node-sources {
      background: #EBF5FF;
      border: 1px solid rgba(186, 230, 253, 0.85);
    }
    .node-bronze {
      background: #F3E8FF;
      border: 1px solid rgba(233, 213, 255, 0.85);
    }
    .node-quality {
      background: #F5F3FF;
      border: 1px solid rgba(221, 214, 254, 0.85);
    }
    .node-silver {
      background: #E0F2FE;
      border: 1px solid rgba(186, 230, 253, 0.85);
    }
    .node-gold {
      background: #FAF5FF;
      border: 1px solid rgba(243, 232, 255, 0.85);
    }
    .node-rejected {
      background: #FFF1F2;
      border: 1px solid rgba(254, 205, 211, 0.85);
    }

    .dag-node:hover {
      border-color: var(--border-strong);
      box-shadow: var(--shadow-sm);
      transform: translateY(-2px);
    }

    .node-tag {
      font-size: 9.5px;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.06em;
      margin-bottom: 6px;
      text-transform: uppercase;
    }

    .node-icon-circle {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 8px;
      box-shadow: var(--shadow-xs);
    }

    .icon-sources { background: linear-gradient(135deg, rgba(217, 238, 247, 0.8) 0%, rgba(200, 230, 245, 0.8) 100%); color: #0284c7; }
    .icon-bronze { background: linear-gradient(135deg, rgba(248, 229, 216, 0.75) 0%, rgba(242, 201, 173, 0.75) 100%); color: #c2410c; }
    .icon-quality { background: linear-gradient(135deg, rgba(232, 228, 248, 0.8) 0%, rgba(241, 237, 252, 0.8) 100%); color: #7c3aed; }
    .icon-silver { background: linear-gradient(135deg, rgba(169, 221, 217, 0.5) 0%, rgba(200, 230, 245, 0.5) 100%); color: #0d9488; }
    .icon-gold { background: linear-gradient(135deg, rgba(254, 243, 199, 0.7) 0%, rgba(253, 230, 138, 0.7) 100%); color: #d97706; }
    .icon-rejected { background: rgba(239, 68, 68, 0.12); color: #dc2626; }

    .node-heading {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
      margin-bottom: 2px;
    }

    .node-metric {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-primary);
      margin-bottom: 2px;
    }

    .node-meta {
      font-size: 10.5px;
      color: var(--text-muted);
      margin-bottom: 8px;
    }

    .node-status-pill {
      font-size: 10px;
      font-weight: 700;
      padding: 3px 9px;
      border-radius: var(--radius-full);
      letter-spacing: 0.02em;
    }

    .pill-green { background: var(--status-success-bg); color: var(--status-success-text); border: 1px solid var(--status-success-border); }
    .pill-blue { background: var(--status-info-bg); color: var(--status-info-text); border: 1px solid var(--status-info-border); }
    .pill-purple { background: rgba(139, 92, 246, 0.12); color: #7c3aed; border: 1px solid rgba(139, 92, 246, 0.28); }
    .pill-gray { background: var(--status-neutral-bg); color: var(--status-neutral-text); border: 1px solid var(--status-neutral-border); }
    .pill-red { background: var(--status-error-bg); color: var(--status-error-text); border: 1px solid var(--status-error-border); }

    .node-gold-planned {
      border: 1.5px dashed var(--border-strong);
      background: var(--bg-subtle-glass);
    }

    .pill-gold-tag {
      color: var(--text-muted);
      font-size: 9px;
    }

    .node-rejected {
      border-color: rgba(239, 68, 68, 0.35);
      background: rgba(254, 242, 242, 0.6);
    }

    .dag-arrow-h {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 4px;
      color: var(--border-strong);
    }

    .dag-fork-svg {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 2px;
    }

    .dag-branch-lanes {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .dag-top-lane {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    /* ROW 3: Analytics Row */
    .analytics-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
    }

    @media (max-width: 1200px) {
      .analytics-row {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    @media (max-width: 680px) {
      .analytics-row {
        grid-template-columns: 1fr;
      }
    }

    .analytics-tile {
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 240px;
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
      transition: all 0.2s ease;
    }

    .analytics-tile:hover {
      border-color: var(--border-strong);
      box-shadow: var(--shadow-md);
    }

    .tile-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border-subtle);
    }

    .tile-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .tile-badge {
      font-size: 11px;
      color: var(--text-muted);
    }

    /* Card 1: Vertical Bars Chart */
    .chart-vertical-bars {
      display: flex;
      gap: 8px;
      height: 165px;
      align-items: flex-end;
      padding-top: 10px;
    }

    .vbars-yaxis {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 130px;
      font-size: 9px;
      color: var(--text-muted);
      text-align: right;
      width: 32px;
      padding-bottom: 22px;
    }

    .vbars-area {
      display: flex;
      flex: 1;
      justify-content: space-around;
      align-items: flex-end;
      height: 100%;
      border-bottom: 1px solid var(--border-default);
      padding-bottom: 2px;
    }

    .vbar-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      height: 100%;
      justify-content: flex-end;
      width: 36px;
    }

    .vbar-tooltip {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      margin-bottom: 3px;
    }

    .vbar-track {
      width: 20px;
      height: 120px;
      background: var(--bg-subtle-glass);
      border-radius: 6px 6px 0 0;
      display: flex;
      align-items: flex-end;
      overflow: hidden;
    }

    .vbar-fill {
      width: 100%;
      background: linear-gradient(180deg, #38bdf8 0%, #0284c7 100%);
      border-radius: 4px 4px 0 0;
      transition: height 0.4s ease;
    }

    .vbar-fill.bg-primary {
      background: linear-gradient(180deg, #38bdf8 0%, #0284c7 100%);
    }

    .vbar-fill.bg-warning {
      background: linear-gradient(180deg, #fbbf24 0%, #f59e0b 100%);
    }

    .vbar-fill.bg-danger {
      background: linear-gradient(180deg, #f87171 0%, #ef4444 100%);
    }

    .vbar-label {
      font-size: 9.5px;
      color: var(--text-secondary);
      margin-top: 5px;
      text-align: center;
      white-space: nowrap;
    }

    /* Card 2 & 3: Donut Charts */
    .donut-card-body {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      flex: 1;
      padding-top: 8px;
    }

    .donut-chart-container {
      width: 105px;
      height: 105px;
      position: relative;
    }

    .donut-svg {
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .donut-legend {
      display: flex;
      flex-direction: column;
      gap: 5px;
      width: 100%;
      margin: 10px 0;
    }

    .donut-legend-item {
      display: flex;
      align-items: center;
      font-size: 11px;
      gap: 6px;
    }

    .legend-color-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .legend-text {
      color: var(--text-secondary);
      flex: 1;
    }

    .legend-metric {
      font-weight: 600;
    }

    .tile-footer-pill {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      padding: 6px 10px;
      border-radius: var(--radius-sm);
      border: 1px solid transparent;
    }

    .bg-success-subtle {
      background: var(--status-success-bg);
    }

    .border-success-subtle {
      border-color: var(--status-success-border);
    }

    .reconciled-pill-badge {
      font-size: 9px;
      font-weight: 700;
      color: var(--status-success-text);
      background: var(--status-success-bg);
      border: 1px solid var(--status-success-border);
      padding: 1px 5px;
      border-radius: var(--radius-xs);
    }

    /* Card 4: Horizontal Violations List */
    .rejection-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 10px;
    }

    .rejection-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rejection-header {
      display: flex;
      align-items: center;
      font-size: 11.5px;
      gap: 4px;
    }

    .field-name {
      font-weight: 700;
      color: var(--text-primary);
    }

    .rule-name {
      color: var(--text-muted);
      font-size: 9.5px;
    }

    .violation-count {
      margin-left: auto;
      font-weight: 700;
      font-size: 11px;
    }

    .rejection-track {
      height: 6px;
      background: var(--bg-subtle-glass);
      border-radius: 3px;
      overflow: hidden;
    }

    .rejection-fill {
      height: 100%;
      background: linear-gradient(90deg, #f87171, #ef4444);
      border-radius: 3px;
      transition: width 0.3s ease;
    }

    /* ROW 4: Recent Pipeline Runs Table */
    .runs-card {
      padding: 16px 20px;
      background: #FFFFFF;
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      box-shadow: 0 4px 16px -2px rgba(15, 23, 42, 0.04), 0 1px 3px -1px rgba(15, 23, 42, 0.02);
    }

    .table-icon-circle {
      width: 32px;
      height: 32px;
      border-radius: var(--radius-sm);
      background: var(--bg-subtle-glass);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-primary);
    }

    .tab-btn-group {
      display: flex;
      background: var(--bg-subtle-glass);
      border-radius: var(--radius-sm);
      padding: 3px;
      gap: 3px;
      border: 1px solid var(--border-default);
    }

    .tab-pill {
      border: none;
      background: transparent;
      padding: 4px 10px;
      border-radius: var(--radius-xs);
      font-size: 11px;
      color: var(--text-secondary);
      cursor: pointer;
      font-weight: 500;
      transition: all 0.15s ease;
    }

    .tab-pill.active {
      background: var(--bg-surface);
      color: var(--accent-primary);
      font-weight: 600;
      box-shadow: var(--shadow-xs);
    }

    .source-circle-icon {
      width: 22px;
      height: 22px;
      border-radius: var(--radius-xs);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .source-blue { background: linear-gradient(135deg, rgba(217, 238, 247, 0.8) 0%, rgba(200, 230, 245, 0.8) 100%); color: #0284c7; }
    .source-green { background: rgba(16, 185, 129, 0.12); color: #059669; }
    .source-amber { background: rgba(245, 158, 11, 0.12); color: #d97706; }
    .source-red { background: rgba(239, 68, 68, 0.12); color: #dc2626; }

    .text-xxs {
      font-size: 10px;
    }
  `],
})
export class DashboardComponent implements OnInit, OnDestroy {
  private readonly sourceService = inject(SourceService);
  private readonly batchService = inject(BatchService);
  private readonly healthService = inject(HealthService);
  private readonly qualityService = inject(QualityService);
  readonly modeService = inject(ModeService);

  private modeSub?: Subscription;

  readonly isLoading = signal<boolean>(true);
  readonly isDbUnavailable = signal<boolean>(false);

  readonly sources = signal<DataSource[]>([]);
  readonly batches = signal<BatchRead[]>([]);
  readonly batchTableRows = signal<BatchRowData[]>([]);

  readonly totalSourcesCount = signal<number>(0);
  readonly activeSourcesCount = signal<number>(0);

  readonly totalBatchesCount = signal<number>(0);
  readonly succeededBatchesCount = signal<number>(0);
  readonly runningBatchesCount = signal<number>(0);
  readonly failedBatchesCount = signal<number>(0);

  readonly totalRecordsReceived = signal<number>(0);
  readonly totalRecordsStored = signal<number>(0);

  readonly totalSilverRecords = signal<number>(0);
  readonly totalRejectedRecords = signal<number>(0);

  readonly batchVolumeStats = signal<{ label: string; source: string; count: number; statusClass: string }[]>([]);
  readonly rejectionReasonStats = signal<{ field: string; rule: string; count: number }[]>([]);

  activeTab: ActivityTab = 'batches';

  totalExaminedRecords(): number {
    return this.totalSilverRecords() + this.totalRejectedRecords();
  }

  qualityYieldPct(): string {
    const total = this.totalExaminedRecords();
    if (total === 0) return '100.0';
    return ((this.totalSilverRecords() / total) * 100).toFixed(1);
  }

  bronzePctReceived(): string {
    const rec = this.totalRecordsReceived();
    if (rec === 0) return '100.0';
    return ((this.totalRecordsStored() / rec) * 100).toFixed(1);
  }

  rejectedPctExamined(): string {
    const total = this.totalExaminedRecords();
    if (total === 0) return '0.0';
    return ((this.totalRejectedRecords() / total) * 100).toFixed(1);
  }

  succeededBatchPct(): string {
    const t = this.totalBatchesCount();
    return t > 0 ? ((this.succeededBatchesCount() / t) * 100).toFixed(0) : '0';
  }

  runningBatchPct(): string {
    const t = this.totalBatchesCount();
    return t > 0 ? ((this.runningBatchesCount() / t) * 100).toFixed(0) : '0';
  }

  failedBatchPct(): string {
    const t = this.totalBatchesCount();
    return t > 0 ? ((this.failedBatchesCount() / t) * 100).toFixed(0) : '0';
  }

  succeededArcLength(): number {
    const t = this.totalBatchesCount();
    return t > 0 ? (this.succeededBatchesCount() / t) * 238.76 : 0;
  }

  runningArcLength(): number {
    const t = this.totalBatchesCount();
    return t > 0 ? (this.runningBatchesCount() / t) * 238.76 : 0;
  }

  failedArcLength(): number {
    const t = this.totalBatchesCount();
    return t > 0 ? (this.failedBatchesCount() / t) * 238.76 : 0;
  }

  silverYieldPct(): string {
    const e = this.totalExaminedRecords();
    return e > 0 ? ((this.totalSilverRecords() / e) * 100).toFixed(1) : '0.0';
  }

  quarantinePct(): string {
    const e = this.totalExaminedRecords();
    return e > 0 ? ((this.totalRejectedRecords() / e) * 100).toFixed(1) : '0.0';
  }

  silverArcLength(): number {
    const e = this.totalExaminedRecords();
    return e > 0 ? (this.totalSilverRecords() / e) * 238.76 : 0;
  }

  quarantineArcLength(): number {
    const e = this.totalExaminedRecords();
    return e > 0 ? (this.totalRejectedRecords() / e) * 238.76 : 0;
  }

  pipelineAvailability(): string {
    const t = this.totalBatchesCount();
    if (t === 0) return 'No Batches Recorded';
    return (((t - this.failedBatchesCount()) / t) * 100).toFixed(1) + '% Completion';
  }

  maxYAxis(): number {
    const counts = this.batchVolumeStats().map((b) => b.count);
    const max = counts.length > 0 ? Math.max(...counts) : 0;
    return max > 0 ? Math.ceil((max * 1.05) / 100) * 100 : 1250;
  }

  maxViolationCount(): number {
    const counts = this.rejectionReasonStats().map((r) => r.count);
    const max = counts.length > 0 ? Math.max(...counts) : 0;
    return max > 0 ? max : 16;
  }

  getSourceColorClass(type: string): string {
    if (type === 'csv') return 'source-blue';
    return 'source-green';
  }

  getFieldsCount(config: ValidationConfig | null | undefined): number {
    if (!config || !config.fields) return 0;
    return Object.keys(config.fields).length;
  }

  ngOnInit(): void {
    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadDashboardData();
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadDashboardData(): void {
    this.isLoading.set(true);

    if (this.modeService.isDemo()) {
      const demoSources = this.modeService.demoSources;
      const demoBatches = this.modeService.demoBatches;
      const metrics = this.modeService.demoSummaryMetrics;

      this.sources.set(demoSources);
      this.batches.set(demoBatches);

      this.totalSourcesCount.set(metrics.totalSources);
      this.activeSourcesCount.set(metrics.activeSources);

      this.totalBatchesCount.set(metrics.totalBatches);
      this.succeededBatchesCount.set(metrics.succeededBatches);
      this.runningBatchesCount.set(metrics.runningBatches);
      this.failedBatchesCount.set(metrics.failedBatches);

      this.totalRecordsReceived.set(metrics.recordsReceived);
      this.totalRecordsStored.set(metrics.recordsStored);
      this.totalSilverRecords.set(metrics.recordsValid);
      this.totalRejectedRecords.set(metrics.recordsRejected);

      // Ingestion Volume Stats
      this.batchVolumeStats.set([
        { label: '#4f9c', source: 'SAP ERP Inventory Stream', count: 500, statusClass: 'bg-primary' },
        { label: '#8a2d', source: 'Shopify Storefront Webhook', count: 1200, statusClass: 'bg-primary' },
        { label: '#c3b5', source: 'Global Freight Carrier EDI', count: 350, statusClass: 'bg-primary' },
        { label: '#d9e0', source: 'Shopify Storefront Webhook', count: 800, statusClass: 'bg-warning' },
        { label: '#f1a2', source: 'Legacy Supplier SFTP Drops', count: 0, statusClass: 'bg-danger' },
      ]);

      // Top Rejection Violations
      this.rejectionReasonStats.set(
        metrics.ruleViolationsDistribution.map((r) => {
          const parts = r.rule.split(':');
          return { field: parts[0] || r.rule, rule: parts[1] || 'constraint', count: r.count };
        })
      );

      // Populate rich table rows matching the reference
      const rows: BatchRowData[] = [
        {
          batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
          source_id: 101,
          source_name: 'SAP ERP Inventory Stream',
          source_type: 'csv',
          status: 'succeeded',
          records_received: 500,
          records_stored: 500,
          examined: 500,
          silver: 465,
          rejected: 35,
          started_str: '1h ago',
          duration_str: '2m 14s',
        },
        {
          batch_id: '8a2d3e91-6f10-4c72-88e5-1d42b904002b',
          source_id: 102,
          source_name: 'Shopify Storefront Webhook',
          source_type: 'rest',
          status: 'succeeded',
          records_received: 1200,
          records_stored: 1200,
          examined: 1200,
          silver: 1180,
          rejected: 20,
          started_str: '26m ago',
          duration_str: '3m 02s',
        },
        {
          batch_id: 'c3b5a710-e92d-4183-b764-8f01c9a6003c',
          source_id: 103,
          source_name: 'Global Freight Carrier EDI',
          source_type: 'csv',
          status: 'succeeded',
          records_received: 350,
          records_stored: 350,
          examined: 350,
          silver: 335,
          rejected: 15,
          started_str: '42m ago',
          duration_str: '1m 47s',
        },
        {
          batch_id: 'd9e0f124-7b43-4a65-8129-3c85a718004d',
          source_id: 102,
          source_name: 'Shopify Storefront Webhook',
          source_type: 'rest',
          status: 'running',
          records_received: 840,
          records_stored: 800,
          examined: null,
          silver: null,
          rejected: null,
          started_str: 'In progress',
          duration_str: '—',
        },
        {
          batch_id: 'f1a2b3c4-9d8e-4f7a-8b6c-5e4d3c2b005e',
          source_id: 104,
          source_name: 'Legacy Supplier SFTP Drops',
          source_type: 'csv',
          status: 'failed',
          records_received: 0,
          records_stored: 0,
          examined: null,
          silver: null,
          rejected: null,
          started_str: '2h ago',
          duration_str: '38s',
        },
      ];

      this.batchTableRows.set(rows);
      this.isDbUnavailable.set(false);
      this.isLoading.set(false);
      return;
    }

    // Live Mode: Reset all signals cleanly to prevent stale demo data
    this.sources.set([]);
    this.batches.set([]);
    this.batchTableRows.set([]);
    this.batchVolumeStats.set([]);
    this.rejectionReasonStats.set([]);
    this.totalSourcesCount.set(0);
    this.activeSourcesCount.set(0);
    this.totalBatchesCount.set(0);
    this.succeededBatchesCount.set(0);
    this.runningBatchesCount.set(0);
    this.failedBatchesCount.set(0);
    this.totalRecordsReceived.set(0);
    this.totalRecordsStored.set(0);
    this.totalSilverRecords.set(0);
    this.totalRejectedRecords.set(0);

    this.healthService.getDatabaseHealth().subscribe({
      next: (res) => {
        this.isDbUnavailable.set(res.database !== 'connected');
      },
      error: () => {
        this.isDbUnavailable.set(true);
      },
    });

    forkJoin({
      sources: this.sourceService.getSources(0, 100).pipe(catchError(() => of([]))),
      batches: this.batchService.getBatches(0, 50).pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ sources, batches }) => {
        this.sources.set(sources);
        this.batches.set(batches);

        this.totalSourcesCount.set(sources.length);
        this.activeSourcesCount.set(sources.filter((s) => s.is_active).length);

        this.totalBatchesCount.set(batches.length);
        this.succeededBatchesCount.set(batches.filter((b) => b.status === 'succeeded').length);
        this.runningBatchesCount.set(batches.filter((b) => b.status === 'running').length);
        this.failedBatchesCount.set(batches.filter((b) => b.status === 'failed').length);

        const recReceived = batches.reduce((acc, b) => acc + (b.records_received || 0), 0);
        const recStored = batches.reduce((acc, b) => acc + (b.records_stored || 0), 0);
        this.totalRecordsReceived.set(recReceived);
        this.totalRecordsStored.set(recStored);

        const sourceMap = new Map<number, DataSource>();
        sources.forEach((s) => sourceMap.set(s.id, s));

        // Dynamic Ingestion Volume Stats from live batches
        const volumeList = batches.slice(0, 5).map((b) => ({
          label: '#' + b.batch_id.slice(0, 4),
          source: sourceMap.get(b.source_id)?.name || `Source #${b.source_id}`,
          count: b.records_stored || 0,
          statusClass: b.status === 'succeeded' ? 'bg-primary' : b.status === 'running' ? 'bg-warning' : 'bg-danger',
        }));
        this.batchVolumeStats.set(volumeList);

        const rows: BatchRowData[] = batches.map((b) => {
          const s = sourceMap.get(b.source_id);
          return {
            batch_id: b.batch_id,
            source_id: b.source_id,
            source_name: s ? s.name : `Source #${b.source_id}`,
            source_type: s ? s.source_type : 'csv',
            status: b.status,
            records_received: b.records_received,
            records_stored: b.records_stored,
            examined: null,
            silver: null,
            rejected: null,
            started_str: b.started_at ? new Date(b.started_at).toLocaleTimeString() : '—',
            duration_str: '—',
          };
        });

        this.batchTableRows.set(rows);
        this.loadMedallionCounts(batches);
        this.isLoading.set(false);
      },
      error: () => {
        this.sources.set([]);
        this.batches.set([]);
        this.batchTableRows.set([]);
        this.batchVolumeStats.set([]);
        this.rejectionReasonStats.set([]);
        this.totalSourcesCount.set(0);
        this.activeSourcesCount.set(0);
        this.totalBatchesCount.set(0);
        this.succeededBatchesCount.set(0);
        this.runningBatchesCount.set(0);
        this.failedBatchesCount.set(0);
        this.totalRecordsReceived.set(0);
        this.totalRecordsStored.set(0);
        this.totalSilverRecords.set(0);
        this.totalRejectedRecords.set(0);
        this.isLoading.set(false);
      },
    });
  }

  private loadMedallionCounts(batches: BatchRead[]): void {
    const succeeded = batches.filter((b) => b.status === 'succeeded');
    if (succeeded.length === 0) {
      this.totalSilverRecords.set(0);
      this.totalRejectedRecords.set(0);
      this.rejectionReasonStats.set([]);
      return;
    }

    let silverSum = 0;
    let rejectedSum = 0;
    const reasonsMap = new Map<string, number>();

    const queries = succeeded.slice(0, 5).map((b) =>
      forkJoin({
        silver: this.qualityService.getSilverRecords(b.batch_id, 0, 100).pipe(catchError(() => of([]))),
        rejected: this.qualityService.getRejectedRecords(b.batch_id, 0, 100).pipe(catchError(() => of([]))),
      })
    );

    forkJoin(queries).subscribe({
      next: (results) => {
        const updatedRows = [...this.batchTableRows()];
        for (let i = 0; i < results.length; i++) {
          const r = results[i];
          const b = succeeded[i];
          silverSum += r.silver.length;
          rejectedSum += r.rejected.length;
          const targetRow = updatedRows.find((row) => row.batch_id === b.batch_id);
          if (targetRow && (r.silver.length > 0 || r.rejected.length > 0)) {
            targetRow.silver = r.silver.length;
            targetRow.rejected = r.rejected.length;
            targetRow.examined = r.silver.length + r.rejected.length;
          }
          // Aggregate live failure reasons
          for (const rej of r.rejected) {
            for (const reason of rej.rejection_reasons || []) {
              const key = `${reason.field}|${reason.error_code}`;
              reasonsMap.set(key, (reasonsMap.get(key) || 0) + 1);
            }
          }
        }
        this.batchTableRows.set(updatedRows);
        this.totalSilverRecords.set(silverSum);
        this.totalRejectedRecords.set(rejectedSum);

        const reasonsList = Array.from(reasonsMap.entries()).map(([k, count]) => {
          const [field, rule] = k.split('|');
          return { field, rule, count };
        }).sort((a, b) => b.count - a.count);

        this.rejectionReasonStats.set(reasonsList);
      },
      error: () => {
        this.totalSilverRecords.set(0);
        this.totalRejectedRecords.set(0);
        this.rejectionReasonStats.set([]);
      },
    });
  }
}
