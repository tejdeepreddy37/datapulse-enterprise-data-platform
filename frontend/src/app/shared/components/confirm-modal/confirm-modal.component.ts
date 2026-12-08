import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div *ngIf="isOpen" class="modal-backdrop" (click)="onBackdropClick($event)">
      <div class="modal-dialog" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h4 class="modal-title">{{ title }}</h4>
          <button class="btn btn-outline btn-sm btn-icon" (click)="cancel.emit()">
            ✕
          </button>
        </div>
        <div class="modal-body">
          <p>{{ message }}</p>
          <ng-content></ng-content>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline" (click)="cancel.emit()">
            {{ cancelLabel }}
          </button>
          <button
            class="btn"
            [ngClass]="confirmButtonClass"
            [disabled]="isLoading"
            (click)="confirm.emit()"
          >
            <span *ngIf="isLoading">Processing...</span>
            <span *ngIf="!isLoading">{{ confirmLabel }}</span>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(15, 23, 42, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
    }
    .modal-dialog {
      background: var(--bg-surface);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-xl);
      width: 100%;
      max-width: 480px;
      box-shadow: var(--shadow-lg), var(--shadow-glass);
      overflow: hidden;
      animation: modalFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 20px;
      border-bottom: 1px solid var(--border-subtle);
    }
    .modal-title {
      font-size: 16px;
      font-weight: 600;
      color: var(--text-primary);
    }
    .modal-body {
      padding: 20px;
      font-size: 14px;
      color: var(--text-secondary);
      line-height: 1.5;
    }
    .modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 14px 20px;
      background: var(--bg-subtle);
      border-top: 1px solid var(--border-subtle);
    }
    @keyframes modalFadeIn {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: scale(1); }
    }
  `],
})
export class ConfirmModalComponent {
  @Input() isOpen = false;
  @Input() title = 'Confirm Action';
  @Input() message = 'Are you sure you want to proceed?';
  @Input() confirmLabel = 'Confirm';
  @Input() cancelLabel = 'Cancel';
  @Input() isDanger = false;
  @Input() isLoading = false;

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  get confirmButtonClass(): string {
    return this.isDanger ? 'btn-danger' : 'btn-primary';
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal-backdrop')) {
      this.cancel.emit();
    }
  }
}
