import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="badge" [ngClass]="badgeClass">
      <span class="badge-dot"></span>
      {{ displayLabel }}
    </span>
  `,
})
export class StatusBadgeComponent {
  @Input({ required: true }) status = '';
  @Input() label?: string;

  get badgeClass(): string {
    const s = (this.status || '').toLowerCase();
    switch (s) {
      case 'succeeded':
      case 'success':
      case 'active':
      case 'valid':
      case 'healthy':
      case 'connected':
        return 'badge-success';
      case 'failed':
      case 'error':
      case 'inactive':
      case 'rejected':
      case 'unconnected':
        return 'badge-error';
      case 'running':
      case 'pending':
      case 'processing':
        return 'badge-warning';
      default:
        return 'badge-neutral';
    }
  }

  get displayLabel(): string {
    if (this.label) return this.label;
    if (!this.status) return 'Unknown';
    return this.status.charAt(0).toUpperCase() + this.status.slice(1);
  }
}
