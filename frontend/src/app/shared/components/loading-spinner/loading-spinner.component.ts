import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-loading-spinner',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="loading-wrapper" [class.inline]="inline">
      <svg class="spinner" viewBox="0 0 50 50">
        <circle
          class="path"
          cx="25"
          cy="25"
          r="20"
          fill="none"
          stroke-width="4"
        ></circle>
      </svg>
      <span *ngIf="message" class="loading-text">{{ message }}</span>
    </div>
  `,
  styles: [`
    .loading-wrapper {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 32px 16px;
      gap: 12px;
    }
    .loading-wrapper.inline {
      flex-direction: row;
      padding: 4px;
      display: inline-flex;
    }
    .spinner {
      animation: rotate 1.5s linear infinite;
      width: 28px;
      height: 28px;
    }
    .inline .spinner {
      width: 16px;
      height: 16px;
    }
    .path {
      stroke: var(--accent-primary);
      stroke-linecap: round;
      animation: dash 1.5s ease-in-out infinite;
    }
    .loading-text {
      font-size: 13px;
      color: var(--text-muted);
      font-weight: 500;
    }
    @keyframes rotate {
      100% { transform: rotate(360deg); }
    }
    @keyframes dash {
      0% { stroke-dasharray: 1, 150; stroke-dashoffset: 0; }
      50% { stroke-dasharray: 90, 150; stroke-dashoffset: -35; }
      100% { stroke-dasharray: 90, 150; stroke-dashoffset: -124; }
    }
  `],
})
export class LoadingSpinnerComponent {
  @Input() message = 'Loading...';
  @Input() inline = false;
}
