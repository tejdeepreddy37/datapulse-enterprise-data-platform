import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { SourceService } from '../../core/services/source.service';
import { IngestionService } from '../../core/services/ingestion.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import { DataSource } from '../../core/models/source.model';
import { IngestionResult, RestIngestionPayload } from '../../core/models/ingestion.model';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';

@Component({
  selector: 'app-ingestion',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    JsonViewerComponent,
  ],
  template: `
    <div class="ingestion-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Data Ingestion Hub</h1>
          <p class="page-subtitle">
            Upload flat files or dispatch authenticated REST queries to stream raw records into Bronze storage
          </p>
        </div>
      </div>

      <!-- Demo Simulation Notice Banner -->
      <div *ngIf="modeService.isDemo()" class="alert alert-info mb-4">
        <div>
          <strong>Demo Simulation Active:</strong> Ingestion runs deterministically and persists valid sample records into Bronze storage. Switch to <strong>Live Mode</strong> in the header for real streaming network persistence.
        </div>
      </div>

      <!-- Database Offline Warning -->
      <div *ngIf="isDbOffline()" class="alert alert-warning mb-4">
        <div>
          <strong>Database Notice:</strong> Unable to connect to PostgreSQL. New data ingestion cannot commit batches to Bronze storage until the database is reachable.
        </div>
      </div>

      <!-- Protocol Tab Selector -->
      <div class="tabs mb-6">
        <button
          class="tab-btn"
          [class.active]="activeTab === 'csv'"
          (click)="switchTab('csv')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
            <polyline points="10 9 9 9 8 9"></polyline>
          </svg>
          CSV File Upload
        </button>
        <button
          class="tab-btn"
          [class.active]="activeTab === 'rest'"
          (click)="switchTab('rest')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="2" y1="12" x2="22" y2="12"></line>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
          </svg>
          REST API Extraction
        </button>
      </div>

      <!-- Main Ingestion Panel Grid -->
      <div class="grid grid-cols-3 gap-6">
        <!-- Form Column (2/3 width) -->
        <div class="col-span-2">
          <!-- CSV Form Card -->
          <div *ngIf="activeTab === 'csv'" class="card p-6">
            <h2 class="card-title mb-4">Ingest CSV Dataset</h2>

            <div class="form-group mb-4">
              <label class="form-label required">Target CSV Data Source</label>
              <select class="form-control" [(ngModel)]="selectedCsvSourceId">
                <option [ngValue]="null" disabled>-- Select Active CSV Connector --</option>
                <option *ngFor="let s of csvSources()" [ngValue]="s.id" [disabled]="!s.is_active">
                  #{{ s.id }} - {{ s.name }} {{ s.is_active ? '(Active)' : '(Inactive)' }}
                </option>
              </select>
              <span class="form-hint">
                Only active connectors can receive new batches.
              </span>
            </div>

            <div class="form-group mb-4">
              <label class="form-label">Delimiter</label>
              <div class="delimiter-options">
                <label class="radio-label">
                  <input type="radio" name="delimiter" [(ngModel)]="csvDelimiter" value="," />
                  Comma (,)
                </label>
                <label class="radio-label">
                  <input type="radio" name="delimiter" [(ngModel)]="csvDelimiter" value=";" />
                  Semicolon (;)
                </label>
                <label class="radio-label">
                  <input type="radio" name="delimiter" [(ngModel)]="csvDelimiter" value="&#9;" />
                  Tab (\\t)
                </label>
                <label class="radio-label">
                  <input type="radio" name="delimiter" [(ngModel)]="csvDelimiter" value="|" />
                  Pipe (|)
                </label>
              </div>
            </div>

            <!-- Drag & Drop Zone -->
            <div class="form-group mb-6">
              <label class="form-label required">Select CSV File (Max 10 MB)</label>
              <div
                class="dropzone"
                [class.dragover]="isDragging()"
                (dragover)="onDragOver($event)"
                (dragleave)="onDragLeave($event)"
                (drop)="onDrop($event)"
                (click)="fileInput.click()"
              >
                <input
                  #fileInput
                  type="file"
                  accept=".csv,text/csv"
                  class="file-input-hidden"
                  (change)="onFileSelected($event)"
                />
                <div *ngIf="!selectedFile()" class="dropzone-prompt">
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="17 8 12 3 7 8"></polyline>
                    <line x1="12" y1="3" x2="12" y2="15"></line>
                  </svg>
                  <div class="dropzone-text">
                    <strong>Click to browse</strong> or drag & drop CSV file here
                  </div>
                  <div class="text-xs text-muted">UTF-8 encoded standard delimiter format</div>
                </div>

                <div *ngIf="selectedFile()" class="dropzone-file">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                  </svg>
                  <div class="file-details">
                    <div class="file-name">{{ selectedFile()?.name }}</div>
                    <div class="file-meta">
                      {{ (selectedFile()?.size || 0) / 1024 | number:'1.0-1' }} KB &bull; {{ selectedFile()?.type || 'text/csv' }}
                    </div>
                  </div>
                  <button type="button" class="btn btn-outline btn-xs" (click)="clearFile($event)">Remove</button>
                </div>
              </div>
            </div>

            <div class="form-actions">
              <button
                class="btn btn-primary btn-lg"
                [disabled]="isUploading() || !selectedCsvSourceId || !selectedFile()"
                (click)="submitCsv()"
              >
                {{ isUploading() ? 'Streaming into Bronze Storage...' : 'Ingest CSV Dataset' }}
              </button>
            </div>
          </div>

          <!-- REST Form Card -->
          <div *ngIf="activeTab === 'rest'" class="card p-6">
            <h2 class="card-title mb-4">Dispatch REST Extraction</h2>

            <div class="form-group mb-4">
              <label class="form-label required">Target REST Data Source</label>
              <select class="form-control" [(ngModel)]="selectedRestSourceId">
                <option [ngValue]="null" disabled>-- Select Active REST Connector --</option>
                <option *ngFor="let s of restSources()" [ngValue]="s.id" [disabled]="!s.is_active">
                  #{{ s.id }} - {{ s.name }} {{ s.is_active ? '(Active)' : '(Inactive)' }}
                </option>
              </select>
            </div>

            <div class="grid grid-cols-4 gap-4 mb-4">
              <div class="col-span-1">
                <label class="form-label required">Method</label>
                <select class="form-control" [(ngModel)]="restPayload.method">
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
              </div>
              <div class="col-span-3">
                <label class="form-label required">Target URL</label>
                <input
                  type="url"
                  class="form-control font-mono text-sm"
                  placeholder="https://api.example.com/v1/orders"
                  [(ngModel)]="restPayload.endpoint_url"
                />
              </div>
            </div>

            <div class="form-group mb-4">
              <label class="form-label">Data Key Path (Optional)</label>
              <input
                type="text"
                class="form-control font-mono text-sm"
                placeholder="e.g. data or response.items (nested extraction root)"
                [(ngModel)]="restPayload.data_key"
              />
              <span class="form-hint">
                Specify dot-separated JSON key if target records are nested inside a response envelope.
              </span>
            </div>

            <!-- Headers & Params Editors -->
            <div class="form-group mb-4">
              <label class="form-label">HTTP Request Headers (JSON Key-Value)</label>
              <textarea
                class="form-control font-mono text-xs"
                rows="3"
                [placeholder]="headersPlaceholder"
                [(ngModel)]="restHeadersJson"
              ></textarea>
              <span class="form-hint text-warning">
                Security note: Tokens and credentials will be redacted in storage metadata.
              </span>
            </div>

            <div class="form-group mb-4">
              <label class="form-label">Query Parameters (JSON Key-Value)</label>
              <textarea
                class="form-control font-mono text-xs"
                rows="3"
                [placeholder]="paramsPlaceholder"
                [(ngModel)]="restParamsJson"
              ></textarea>
            </div>

            <div *ngIf="restPayload.method === 'POST'" class="form-group mb-4">
              <label class="form-label">Request Body (JSON)</label>
              <textarea
                class="form-control font-mono text-xs"
                rows="4"
                [placeholder]="bodyPlaceholder"
                [(ngModel)]="restBodyJson"
              ></textarea>
            </div>

            <div class="form-actions">
              <button
                class="btn btn-primary btn-lg"
                [disabled]="isUploading() || !selectedRestSourceId || !restPayload.endpoint_url.trim()"
                (click)="submitRest()"
              >
                {{ isUploading() ? 'Querying & Ingesting...' : 'Dispatch REST Query' }}
              </button>
            </div>
          </div>
        </div>

        <!-- Ingestion Status / Result Column (1/3 width) -->
        <div class="col-span-1">
          <!-- Loading Card -->
          <div *ngIf="isUploading()" class="card p-6 text-center">
            <app-loading-spinner message="Persisting raw records in Bronze layer..."></app-loading-spinner>
          </div>

          <!-- Result Card -->
          <div *ngIf="!isUploading() && ingestionResult()" class="card p-6">
            <div class="flex items-center justify-between mb-4">
              <h3 class="card-title mb-0">Ingestion Telemetry</h3>
              <app-status-badge [status]="ingestionResult()!.status"></app-status-badge>
            </div>

            <div class="metric-row mb-3">
              <span class="metric-key">Batch UUID:</span>
              <span class="font-mono text-xs text-primary font-bold copyable" (click)="copyBatchId()">
                {{ ingestionResult()!.batch_id.slice(0, 8) }}...{{ ingestionResult()!.batch_id.slice(-6) }}
              </span>
            </div>

            <div class="metric-row mb-3">
              <span class="metric-key">Records Extracted:</span>
              <span class="font-bold">{{ ingestionResult()!.records_count | number }}</span>
            </div>

            <div class="metric-row mb-3">
              <span class="metric-key">Records Stored (Bronze):</span>
              <span class="font-bold text-success">{{ ingestionResult()!.records_stored | number }}</span>
            </div>

            <div class="divider my-4"></div>

            <div class="mb-4">
              <div class="text-xs font-semibold text-muted mb-2">Ingestion Metadata & Audit:</div>
              <app-json-viewer [data]="ingestionResult()!.metadata"></app-json-viewer>
            </div>

            <div class="action-stack">
              <a
                [routerLink]="['/batches']"
                class="btn btn-secondary btn-sm w-full mb-2"
              >
                View in Pipeline Runs / Batches &rarr;
              </a>
              <a
                [routerLink]="['/bronze']"
                [queryParams]="{ batch: ingestionResult()!.batch_id }"
                class="btn btn-outline btn-sm w-full mb-2"
              >
                Explore Bronze Raw Records &rarr;
              </a>
              <a
                [routerLink]="['/data-quality']"
                [queryParams]="{ batch: ingestionResult()!.batch_id }"
                class="btn btn-primary btn-sm w-full"
              >
                Execute Quality Validation Gate &rarr;
              </a>
            </div>
          </div>

          <!-- Initial Guidance Card -->
          <div *ngIf="!isUploading() && !ingestionResult()" class="card p-6 bg-subtle">
            <h3 class="text-sm font-semibold mb-2">Medallion Ingestion Architecture</h3>
            <p class="text-xs text-muted mb-4">
              When data is ingested via CSV or REST, it enters the immutable <strong>Bronze Layer</strong>.
            </p>
            <ul class="text-xs text-muted list-disc pl-4 space-y-2">
              <li>Raw payload is captured without transformation.</li>
              <li>Batch metadata records payload bytes, duration, and client parameters.</li>
              <li>Sensitive headers and tokens are scrubbed using deep-redaction.</li>
              <li>Once stored, you can validate and clean records into the Silver layer partition.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .ingestion-page {
      display: flex;
      flex-direction: column;
    }
    .card {
      padding: 24px;
      background: var(--bg-card);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-card);
    }
    .tabs {
      display: flex;
      gap: 8px;
      border-bottom: 1px solid var(--border-subtle);
      padding-bottom: 8px;
    }
    .tab-btn {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 18px;
      border: 1px solid transparent;
      background: transparent;
      border-radius: var(--radius-sm);
      font-size: 0.875rem;
      font-weight: 500;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.16s ease;
    }
    .tab-btn:hover {
      background-color: var(--bg-hover);
      color: var(--accent-primary);
    }
    .tab-btn.active {
      background-color: var(--bg-surface);
      color: var(--accent-primary);
      box-shadow: var(--shadow-sm);
      border-color: var(--border-default);
      font-weight: 600;
    }
    .col-span-2 {
      grid-column: span 2;
    }
    .col-span-1 {
      grid-column: span 1;
    }
    .col-span-3 {
      grid-column: span 3;
    }
    .delimiter-options {
      display: flex;
      gap: 16px;
      margin-top: 6px;
    }
    .radio-label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.8125rem;
      cursor: pointer;
    }
    .dropzone {
      border: 2px dashed var(--border-default);
      border-radius: var(--radius-xl);
      padding: 36px 24px;
      text-align: center;
      background: var(--bg-surface-glass);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      box-shadow: var(--shadow-xs);
    }
    .dropzone:hover, .dropzone.dragover {
      border-color: var(--accent-primary);
      background: linear-gradient(135deg, rgba(217, 238, 247, 0.45) 0%, rgba(232, 228, 248, 0.35) 100%);
      transform: translateY(-1px);
      box-shadow: var(--shadow-sm);
    }
    .file-input-hidden {
      display: none;
    }
    .dropzone-prompt svg {
      color: var(--accent-primary);
      margin-bottom: 8px;
    }
    .dropzone-text {
      font-size: 0.875rem;
      margin-bottom: 4px;
      color: var(--text-primary);
    }
    .dropzone-file {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background-color: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      padding: 14px 18px;
      border-radius: var(--radius-lg);
      border: 1px solid var(--border-default);
      box-shadow: var(--shadow-sm);
    }
    .file-details {
      flex: 1;
      text-align: left;
    }
    .file-name {
      font-weight: 600;
      font-size: 0.875rem;
    }
    .file-meta {
      font-size: 0.75rem;
      color: var(--text-muted);
    }
    .metric-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.8125rem;
    }
    .metric-key {
      color: var(--text-secondary);
    }
    .copyable {
      cursor: pointer;
      text-decoration: underline;
    }
    .bg-subtle {
      background-color: var(--bg-app);
    }
    .action-stack a {
      text-decoration: none;
      display: block;
      text-align: center;
    }
  `],
})
export class IngestionComponent implements OnInit {
  private sourceService = inject(SourceService);
  private ingestionService = inject(IngestionService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  readonly modeService = inject(ModeService);

  activeTab: 'csv' | 'rest' = 'csv';

  allSources = signal<DataSource[]>([]);
  csvSources = signal<DataSource[]>([]);
  restSources = signal<DataSource[]>([]);
  isDbOffline = signal<boolean>(false);

  readonly headersPlaceholder = '{\n  "Authorization": "Bearer token",\n  "Accept": "application/json"\n}';
  readonly paramsPlaceholder = '{\n  "limit": 50,\n  "status": "completed"\n}';
  readonly bodyPlaceholder = '{\n  "query": "active_orders"\n}';

  // CSV State
  selectedCsvSourceId: number | null = null;
  csvDelimiter = ',';
  selectedFile = signal<File | null>(null);
  isDragging = signal<boolean>(false);

  // REST State
  selectedRestSourceId: number | null = null;
  restPayload: RestIngestionPayload = {
    endpoint_url: '',
    method: 'GET',
    headers: {},
    params: {},
    body: undefined,
    data_key: '',
  };
  restHeadersJson = '';
  restParamsJson = '';
  restBodyJson = '';

  // Process State
  isUploading = signal<boolean>(false);
  ingestionResult = signal<IngestionResult | null>(null);

  private modeSub?: Subscription;

  ngOnInit(): void {
    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadSources();
      this.ingestionResult.set(null);
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadSources(): void {
    this.isDbOffline.set(false);
    this.sourceService.getSources(0, 100).subscribe({
      next: (sources) => {
        this.allSources.set(sources);
        this.csvSources.set(sources.filter((s) => s.source_type === 'csv'));
        this.restSources.set(sources.filter((s) => s.source_type === 'rest'));

        // Check query params for preselection
        this.route.queryParams.subscribe((params) => {
          if (params['sourceId']) {
            const sid = Number(params['sourceId']);
            const found = sources.find((s) => s.id === sid);
            if (found) {
              if (found.source_type === 'csv') {
                this.activeTab = 'csv';
                this.selectedCsvSourceId = sid;
              } else {
                this.activeTab = 'rest';
                this.selectedRestSourceId = sid;
              }
            }
          }
        });
      },
      error: (err) => {
        if (err.status === 503 || err.status === 500) {
          this.isDbOffline.set(true);
        } else {
          this.toast.error('Failed to load data sources: ' + err.message);
        }
      },
    });
  }

  switchTab(tab: 'csv' | 'rest'): void {
    this.activeTab = tab;
    this.ingestionResult.set(null);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
    if (event.dataTransfer && event.dataTransfer.files.length > 0) {
      this.handleFile(event.dataTransfer.files[0]);
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFile(input.files[0]);
    }
  }

  private handleFile(file: File): void {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      this.toast.error('Only .csv files are supported. Please select a valid CSV file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.toast.error('File exceeds 10MB limit. Please upload a smaller dataset.');
      return;
    }
    this.selectedFile.set(file);
  }

  clearFile(event: Event): void {
    event.stopPropagation();
    this.selectedFile.set(null);
  }

  submitCsv(): void {
    if (!this.selectedCsvSourceId || !this.selectedFile()) return;

    const source = this.allSources().find((s) => s.id === this.selectedCsvSourceId);
    if (!source || !source.is_active) {
      this.toast.error('Selected data source is inactive. Ingestion cannot proceed on inactive connectors.');
      return;
    }

    if (!this.selectedFile()!.name.toLowerCase().endsWith('.csv')) {
      this.toast.error('Only .csv files are supported. Please select a valid CSV file.');
      return;
    }

    this.isUploading.set(true);
    this.ingestionResult.set(null);

    this.ingestionService
      .ingestCsv(this.selectedCsvSourceId, this.selectedFile()!, this.csvDelimiter)
      .subscribe({
        next: (res) => {
          this.ingestionResult.set(res);
          this.isUploading.set(false);
          this.toast.success(
            `CSV Ingestion Complete: ${res.records_stored} records persisted to Bronze!`
          );
        },
        error: (err) => {
          this.isUploading.set(false);
          this.toast.error(
            'CSV Ingestion Failed: ' + (err.error?.detail || err.message)
          );
        },
      });
  }

  submitRest(): void {
    if (!this.selectedRestSourceId || !this.restPayload.endpoint_url.trim()) return;

    const source = this.allSources().find((s) => s.id === this.selectedRestSourceId);
    if (!source || !source.is_active) {
      this.toast.error('Selected data source is inactive. Ingestion cannot proceed on inactive connectors.');
      return;
    }

    // Parse JSON headers/params/body if provided
    let headers: Record<string, string> | undefined = undefined;
    let params: Record<string, any> | undefined = undefined;
    let body: Record<string, any> | undefined = undefined;

    if (this.restHeadersJson.trim()) {
      try {
        headers = JSON.parse(this.restHeadersJson);
      } catch (e: any) {
        this.toast.error('Invalid Headers JSON: ' + e.message);
        return;
      }
    }

    if (this.restParamsJson.trim()) {
      try {
        params = JSON.parse(this.restParamsJson);
      } catch (e: any) {
        this.toast.error('Invalid Query Params JSON: ' + e.message);
        return;
      }
    }

    if (this.restPayload.method === 'POST' && this.restBodyJson.trim()) {
      try {
        body = JSON.parse(this.restBodyJson);
      } catch (e: any) {
        this.toast.error('Invalid Request Body JSON: ' + e.message);
        return;
      }
    }

    const payload: RestIngestionPayload = {
      endpoint_url: this.restPayload.endpoint_url.trim(),
      method: this.restPayload.method,
      headers: headers,
      params: params,
      body: body,
      data_key: this.restPayload.data_key ? this.restPayload.data_key.trim() : undefined,
    };

    this.isUploading.set(true);
    this.ingestionResult.set(null);

    this.ingestionService.ingestRest(this.selectedRestSourceId, payload).subscribe({
      next: (res) => {
        this.ingestionResult.set(res);
        this.isUploading.set(false);
        this.toast.success(
          `REST Extraction Complete: ${res.records_stored} records persisted to Bronze!`
        );
      },
      error: (err) => {
        this.isUploading.set(false);
        this.toast.error(
          'REST Extraction Failed: ' + (err.error?.detail || err.message)
        );
      },
    });
  }

  copyBatchId(): void {
    if (this.ingestionResult()) {
      navigator.clipboard.writeText(this.ingestionResult()!.batch_id);
      this.toast.info('Batch UUID copied to clipboard.');
    }
  }
}
