import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SourceService } from '../../core/services/source.service';
import { ToastService } from '../../core/services/toast.service';
import { ModeService } from '../../core/services/mode.service';
import { DataSource, SourceCreate, SourceUpdate, SourceType, ValidationConfig } from '../../core/models/source.model';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import { JsonViewerComponent } from '../../shared/components/json-viewer/json-viewer.component';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

@Component({
  selector: 'app-sources',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ConfirmModalComponent,
    JsonViewerComponent,
    TimeAgoPipe,
  ],
  template: `
    <div class="sources-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Data Sources</h1>
          <p class="page-subtitle">
            Configure connectors, define validation schemas, and manage ingestion pipelines
          </p>
        </div>
        <div class="header-actions">
          <button class="btn btn-outline btn-sm" (click)="loadSources()">
            Refresh
          </button>
          <button class="btn btn-primary btn-sm" (click)="openCreateModal()">
            + Register Source
          </button>
        </div>
      </div>

      <!-- Filters & Search Toolbar -->
      <div class="toolbar card mb-4">
        <div class="toolbar-content">
          <div class="search-box">
            <input
              type="text"
              class="form-control form-control-sm"
              placeholder="Search sources by name..."
              [(ngModel)]="searchQuery"
              (input)="applyFilters()"
            />
          </div>
          <div class="filter-group">
            <label class="filter-label">Status:</label>
            <select
              class="form-control form-control-sm"
              [(ngModel)]="statusFilter"
              (change)="loadSources()"
            >
              <option value="all">All Sources</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Representative Sample Notice in Demo Mode -->
      <div class="sample-audit-notice mb-4" *ngIf="modeService.isDemo()">
        <span class="badge badge-warning">REPRESENTATIVE SAMPLE DATA</span>
        <span class="text-xs text-muted">
          Displaying 4 deterministic demo sources (SAP ERP, Shopify Webhook, Carrier EDI, Supplier SFTP).
        </span>
      </div>

      <!-- Database Offline Warning -->
      <div *ngIf="isDbOffline()" class="alert alert-warning mb-4">
        <div>
          <strong>Database Notice:</strong> Unable to connect to PostgreSQL. Connector configurations cannot be loaded or modified until the database is reachable.
        </div>
      </div>

      <!-- Loading State -->
      <app-loading-spinner *ngIf="isLoading()" message="Loading data sources..."></app-loading-spinner>

      <!-- Empty State -->
      <app-empty-state
        *ngIf="!isLoading() && filteredSources().length === 0"
        title="No Data Sources Found"
        message="Get started by registering a new CSV or REST connector to begin ingesting data."
        actionLabel="Register Source"
        (action)="openCreateModal()"
      ></app-empty-state>

      <!-- Sources Table -->
      <div *ngIf="!isLoading() && filteredSources().length > 0" class="card overflow-hidden">
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 80px;">ID</th>
                <th>Source Name</th>
                <th>Protocol</th>
                <th>Status</th>
                <th>Validation Rules</th>
                <th>Created</th>
                <th style="text-align: right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let source of filteredSources()">
                <td class="font-mono text-xs font-semibold">#{{ source.id }}</td>
                <td>
                  <div class="font-semibold text-primary">{{ source.name }}</div>
                </td>
                <td>
                  <span
                    class="badge"
                    [ngClass]="source.source_type === 'csv' ? 'badge-primary' : 'badge-neutral'"
                  >
                    {{ source.source_type.toUpperCase() }}
                  </span>
                </td>
                <td>
                  <app-status-badge
                    [status]="source.is_active ? 'active' : 'inactive'"
                  ></app-status-badge>
                </td>
                <td>
                  <span
                    *ngIf="hasRules(source)"
                    class="badge badge-success cursor-pointer"
                    (click)="inspectRules(source)"
                    title="Click to view schema"
                  >
                    {{ getRuleCount(source) }} rules configured
                  </span>
                  <span *ngIf="!hasRules(source)" class="text-xs text-muted">
                    No validation rules
                  </span>
                </td>
                <td class="text-xs text-muted">
                  {{ source.created_at | timeAgo }}
                </td>
                <td style="text-align: right;">
                  <div class="action-buttons">
                    <button
                      class="btn btn-outline btn-xs"
                      (click)="openEditModal(source)"
                      title="Edit source"
                    >
                      Edit
                    </button>
                    <button
                      *ngIf="source.is_active"
                      class="btn btn-outline btn-xs text-warning"
                      (click)="confirmDeactivate(source)"
                      title="Deactivate connector"
                    >
                      Deactivate
                    </button>
                    <button
                      *ngIf="!source.is_active"
                      class="btn btn-outline btn-xs text-success"
                      (click)="confirmActivate(source)"
                      title="Activate connector"
                    >
                      Activate
                    </button>
                    <a
                      [routerLink]="['/ingestion']"
                      [queryParams]="{ sourceId: source.id }"
                      class="btn btn-primary btn-xs"
                      title="Ingest data"
                    >
                      Ingest
                    </a>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Create / Edit Modal -->
      <div *ngIf="showModal()" class="modal-backdrop">
        <div class="modal-dialog modal-lg">
          <div class="modal-header">
            <h3 class="modal-title">
              {{ isEditing() ? 'Edit Data Source #' + editingSourceId() : 'Register New Data Source' }}
            </h3>
            <button class="modal-close" (click)="closeModal()">&times;</button>
          </div>
          <div class="modal-body">
            <div class="form-group mb-4">
              <label class="form-label required">Source Name</label>
              <input
                type="text"
                class="form-control"
                placeholder="e.g. ERP Inventory Feed, Shopify Webhook"
                [(ngModel)]="formData.name"
              />
            </div>

            <div class="form-group mb-4">
              <label class="form-label required">Source Protocol</label>
              <select
                class="form-control"
                [(ngModel)]="formData.source_type"
                [disabled]="isEditing()"
              >
                <option value="csv">CSV (File Upload / Multipart)</option>
                <option value="rest">REST (HTTP GET / POST Endpoint)</option>
              </select>
              <span *ngIf="isEditing()" class="form-hint">
                Protocol type cannot be changed once created.
              </span>
            </div>

            <div class="form-group mb-4">
              <div class="flex items-center justify-between mb-2">
                <label class="form-label mb-0">Validation Configuration (JSON Schema)</label>
                <button
                  type="button"
                  class="btn btn-outline btn-xs"
                  (click)="loadSchemaTemplate()"
                >
                  Load Sample Template
                </button>
              </div>
              <textarea
                class="form-control font-mono text-xs"
                rows="8"
                [placeholder]="jsonPlaceholder"
                [(ngModel)]="validationConfigJson"
              ></textarea>
              <span class="form-hint">
                Define version and fields with rules. Leave empty if no validation is needed.
              </span>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-outline" (click)="closeModal()">Cancel</button>
            <button
              class="btn btn-primary"
              [disabled]="isSubmitting() || !formData.name.trim()"
              (click)="saveSource()"
            >
              {{ isSubmitting() ? 'Saving...' : (isEditing() ? 'Update Source' : 'Register Source') }}
            </button>
          </div>
        </div>
      </div>

      <!-- Inspect Schema Modal -->
      <div *ngIf="inspectingSchema()" class="modal-backdrop">
        <div class="modal-dialog">
          <div class="modal-header">
            <h3 class="modal-title">Validation Schema: {{ inspectedSourceName() }}</h3>
            <button class="modal-close" (click)="closeInspectModal()">&times;</button>
          </div>
          <div class="modal-body">
            <app-json-viewer [data]="inspectedSchemaData()"></app-json-viewer>
          </div>
          <div class="modal-footer">
            <button class="btn btn-primary" (click)="closeInspectModal()">Close</button>
          </div>
        </div>
      </div>

      <!-- Confirmation Modal -->
      <app-confirm-modal
        [isOpen]="confirmModalOpen()"
        [title]="confirmModalTitle()"
        [message]="confirmModalMessage()"
        [confirmLabel]="confirmModalActionLabel()"
        [isDanger]="confirmModalIsDanger()"
        (confirm)="handleConfirmAction()"
        (cancel)="closeConfirmModal()"
      ></app-confirm-modal>
    </div>
  `,
  styles: [`
    .sources-page {
      display: flex;
      flex-direction: column;
    }
    .toolbar-content {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 12px 16px;
    }
    .search-box {
      flex: 1;
      max-width: 380px;
    }
    .filter-group {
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
    }
    .cursor-pointer {
      cursor: pointer;
    }
  `],
})
export class SourcesComponent implements OnInit {
  private sourceService = inject(SourceService);
  private toast = inject(ToastService);

  sources = signal<DataSource[]>([]);
  filteredSources = signal<DataSource[]>([]);
  isLoading = signal<boolean>(true);
  isSubmitting = signal<boolean>(false);
  isDbOffline = signal<boolean>(false);

  searchQuery = '';
  statusFilter: 'all' | 'active' | 'inactive' = 'all';

  readonly jsonPlaceholder = '{\n  "version": 1,\n  "fields": {\n    "sku": { "type": "string", "required": true }\n  }\n}';

  // Modal State
  showModal = signal<boolean>(false);
  isEditing = signal<boolean>(false);
  editingSourceId = signal<number | null>(null);

  formData: { name: string; source_type: SourceType } = {
    name: '',
    source_type: 'csv',
  };
  validationConfigJson = '';

  // Inspect Modal
  inspectingSchema = signal<boolean>(false);
  inspectedSourceName = signal<string>('');
  inspectedSchemaData = signal<Record<string, any>>({});

  readonly modeService = inject(ModeService);
  private modeSub?: Subscription;

  // Confirm Modal
  confirmModalOpen = signal<boolean>(false);
  confirmModalTitle = signal<string>('');
  confirmModalMessage = signal<string>('');
  confirmModalActionLabel = signal<string>('Confirm');
  confirmModalIsDanger = signal<boolean>(false);
  pendingAction: (() => void) | null = null;

  ngOnInit(): void {
    this.modeSub = this.modeService.mode$.subscribe(() => {
      this.loadSources();
    });
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  loadSources(): void {
    this.isLoading.set(true);
    this.isDbOffline.set(false);
    if (!this.modeService.isDemo()) {
      this.sources.set([]);
      this.filteredSources.set([]);
    }
    const isActiveParam =
      this.statusFilter === 'active'
        ? true
        : this.statusFilter === 'inactive'
        ? false
        : undefined;

    this.sourceService.getSources(0, 100, isActiveParam).subscribe({
      next: (data) => {
        this.sources.set(data);
        this.applyFilters();
        this.isLoading.set(false);
      },
      error: (err) => {
        if (err.status === 503 || err.status === 500) {
          this.isDbOffline.set(true);
        } else {
          this.toast.error('Failed to load data sources: ' + (err.error?.detail || err.message));
        }
        this.isLoading.set(false);
      },
    });
  }

  applyFilters(): void {
    let result = this.sources();
    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase();
      result = result.filter((s) => s.name.toLowerCase().includes(q));
    }
    this.filteredSources.set(result);
  }

  hasRules(source: DataSource): boolean {
    return !!source.validation_config && !!source.validation_config.fields && Object.keys(source.validation_config.fields).length > 0;
  }

  getRuleCount(source: DataSource): number {
    if (!source.validation_config || !source.validation_config.fields) return 0;
    return Object.keys(source.validation_config.fields).length;
  }

  inspectRules(source: DataSource): void {
    this.inspectedSourceName.set(source.name);
    this.inspectedSchemaData.set(source.validation_config || {});
    this.inspectingSchema.set(true);
  }

  closeInspectModal(): void {
    this.inspectingSchema.set(false);
  }

  openCreateModal(): void {
    this.isEditing.set(false);
    this.editingSourceId.set(null);
    this.formData = { name: '', source_type: 'csv' };
    this.validationConfigJson = '';
    this.showModal.set(true);
  }

  openEditModal(source: DataSource): void {
    this.isEditing.set(true);
    this.editingSourceId.set(source.id);
    this.formData = { name: source.name, source_type: source.source_type };
    this.validationConfigJson = source.validation_config
      ? JSON.stringify(source.validation_config, null, 2)
      : '';
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
  }

  loadSchemaTemplate(): void {
    const template: ValidationConfig = {
      version: 1,
      fields: {
        product_id: { type: 'string', required: true, trim: true },
        quantity: { type: 'integer', required: true, min: 0 },
        unit_price: { type: 'number', required: true, min: 0.01 },
        status: { type: 'string', allowed_values: ['PENDING', 'SHIPPED', 'DELIVERED'] },
      },
    };
    this.validationConfigJson = JSON.stringify(template, null, 2);
  }

  saveSource(): void {
    let parsedConfig: ValidationConfig | null = null;
    if (this.validationConfigJson.trim()) {
      try {
        parsedConfig = JSON.parse(this.validationConfigJson);
      } catch (e: any) {
        this.toast.error('Invalid JSON in validation configuration: ' + e.message);
        return;
      }
    }

    this.isSubmitting.set(true);

    if (this.isEditing() && this.editingSourceId()) {
      const payload: SourceUpdate = {
        name: this.formData.name.trim(),
        validation_config: parsedConfig,
      };
      this.sourceService.updateSource(this.editingSourceId()!, payload).subscribe({
        next: (updated) => {
          this.toast.success(`Source "${updated.name}" updated successfully.`);
          this.closeModal();
          this.isSubmitting.set(false);
          this.loadSources();
        },
        error: (err) => {
          this.toast.error('Update failed: ' + (err.error?.detail || err.message));
          this.isSubmitting.set(false);
        },
      });
    } else {
      const payload: SourceCreate = {
        name: this.formData.name.trim(),
        source_type: this.formData.source_type,
        validation_config: parsedConfig,
      };
      this.sourceService.createSource(payload).subscribe({
        next: (created) => {
          this.toast.success(`Source "${created.name}" created successfully.`);
          this.closeModal();
          this.isSubmitting.set(false);
          this.loadSources();
        },
        error: (err) => {
          this.toast.error('Registration failed: ' + (err.error?.detail || err.message));
          this.isSubmitting.set(false);
        },
      });
    }
  }

  confirmDeactivate(source: DataSource): void {
    this.confirmModalTitle.set('Deactivate Data Source');
    this.confirmModalMessage.set(
      `Are you sure you want to deactivate "${source.name}"? Active ingestion requests for this source will be rejected.`
    );
    this.confirmModalActionLabel.set('Deactivate');
    this.confirmModalIsDanger.set(true);
    this.pendingAction = () => {
      this.sourceService.deactivateSource(source.id).subscribe({
        next: () => {
          this.toast.success(`Source "${source.name}" deactivated.`);
          this.loadSources();
        },
        error: (err) => this.toast.error('Failed to deactivate: ' + (err.error?.detail || err.message)),
      });
    };
    this.confirmModalOpen.set(true);
  }

  confirmActivate(source: DataSource): void {
    this.confirmModalTitle.set('Activate Data Source');
    this.confirmModalMessage.set(`Enable ingestion for "${source.name}"?`);
    this.confirmModalActionLabel.set('Activate');
    this.confirmModalIsDanger.set(false);
    this.pendingAction = () => {
      this.sourceService.activateSource(source.id).subscribe({
        next: () => {
          this.toast.success(`Source "${source.name}" activated.`);
          this.loadSources();
        },
        error: (err) => this.toast.error('Failed to activate: ' + (err.error?.detail || err.message)),
      });
    };
    this.confirmModalOpen.set(true);
  }

  handleConfirmAction(): void {
    if (this.pendingAction) {
      this.pendingAction();
      this.pendingAction = null;
    }
    this.confirmModalOpen.set(false);
  }

  closeConfirmModal(): void {
    this.confirmModalOpen.set(false);
    this.pendingAction = null;
  }
}
