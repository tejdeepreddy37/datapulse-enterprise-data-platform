import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService, ToastMessage } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-viewport">
      <div
        *ngFor="let toast of toastService.toasts()"
        class="toast-item"
        [ngClass]="'toast-' + toast.type"
      >
        <div class="toast-content">
          <strong *ngIf="toast.title" class="toast-title">{{ toast.title }}</strong>
          <span class="toast-msg">{{ toast.message }}</span>
        </div>
        <button class="toast-close" (click)="toastService.dismiss(toast.id)">✕</button>
      </div>
    </div>
  `,
  styles: [`
    .toast-viewport {
      position: fixed;
      top: 72px;
      right: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      z-index: 2000;
      max-width: 380px;
      pointer-events: none;
    }
    .toast-item {
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-lg), var(--shadow-glass);
      background: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: 1px solid var(--border-default);
      animation: slideIn 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .toast-content {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 13px;
    }
    .toast-title {
      font-weight: 600;
    }
    .toast-msg {
      color: var(--text-secondary);
    }
    .toast-close {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 12px;
      padding: 2px 4px;
      border-radius: 4px;
    }
    .toast-close:hover {
      background: var(--bg-hover);
      color: var(--text-primary);
    }
    .toast-success {
      border-left: 4px solid var(--status-success-text);
    }
    .toast-error {
      border-left: 4px solid var(--status-error-text);
    }
    .toast-warning {
      border-left: 4px solid var(--status-warning-text);
    }
    .toast-info {
      border-left: 4px solid var(--status-info-text);
    }
    @keyframes slideIn {
      from { transform: translateX(100%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
  `],
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
}
