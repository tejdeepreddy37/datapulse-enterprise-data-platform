import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="empty-state-box">
      <div class="empty-icon" [ngClass]="iconClass">
        <svg *ngIf="iconType === 'check'" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
          <polyline points="22 4 12 14.01 9 11.01"></polyline>
        </svg>
        <svg *ngIf="iconType === 'database'" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
        </svg>
        <svg *ngIf="iconType === 'quarantine'" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
          <polyline points="9 12 11 14 15 10"></polyline>
        </svg>
        <svg *ngIf="!iconType || iconType === 'search'" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
      </div>
      <h3 class="empty-title">{{ title }}</h3>
      <p class="empty-message">{{ displayDescription }}</p>
      
      <div class="empty-actions" *ngIf="actionLabel">
        <a *ngIf="actionLink" [routerLink]="actionLink" class="btn btn-primary btn-sm">
          {{ actionLabel }}
        </a>
        <button *ngIf="!actionLink" class="btn btn-primary btn-sm" (click)="action.emit()">
          {{ actionLabel }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    .empty-state-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 48px 24px;
      text-align: center;
      border: 1px dashed var(--border-default);
      border-radius: var(--radius-xl);
      background: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      margin: 16px 0;
      box-shadow: var(--shadow-sm);
    }
    .empty-icon {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: linear-gradient(135deg, rgba(217, 238, 247, 0.6) 0%, rgba(232, 228, 248, 0.5) 100%);
      border: 1px solid var(--border-default);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--accent-primary);
      margin-bottom: 16px;
      box-shadow: var(--shadow-xs);
      transition: all 0.2s ease;
    }
    .empty-icon.icon-success {
      background: rgba(16, 185, 129, 0.12);
      border-color: rgba(16, 185, 129, 0.3);
      color: #059669;
    }
    .empty-icon.icon-quarantine {
      background: linear-gradient(135deg, rgba(200, 230, 245, 0.6) 0%, rgba(232, 228, 248, 0.5) 100%);
      border-color: rgba(186, 220, 243, 0.8);
      color: #0284c7;
    }
    .empty-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--text-primary);
      margin-bottom: 6px;
      letter-spacing: -0.01em;
    }
    .empty-message {
      font-size: 13px;
      color: var(--text-secondary);
      max-width: 480px;
      line-height: 1.45;
      margin-bottom: 18px;
    }
    .empty-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }
  `],
})
export class EmptyStateComponent {
  @Input() title = 'No data available';
  @Input() message?: string;
  @Input() description?: string;
  @Input() actionLabel?: string;
  @Input() actionLink?: string;
  @Input() iconType?: 'search' | 'database' | 'check' | 'quarantine';
  @Output() action = new EventEmitter<void>();

  get displayDescription(): string {
    return this.description || this.message || 'There are no records to display at this time.';
  }

  get iconClass(): string {
    if (this.iconType === 'check') return 'icon-success';
    if (this.iconType === 'quarantine') return 'icon-quarantine';
    return '';
  }
}
