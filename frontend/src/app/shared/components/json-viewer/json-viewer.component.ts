import { Component, Input, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-json-viewer',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="json-container">
      <div class="json-header">
        <span class="json-title">{{ title || 'Payload Inspector' }}</span>
        <button class="btn btn-outline btn-sm" (click)="copyJson()">
          <span *ngIf="copied()">Copied!</span>
          <span *ngIf="!copied()">Copy JSON</span>
        </button>
      </div>
      <pre class="json-body"><code>{{ formattedJson() }}</code></pre>
    </div>
  `,
  styles: [`
    .json-container {
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      overflow: hidden;
      background-color: var(--bg-card);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      box-shadow: var(--shadow-sm);
    }
    .json-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 16px;
      background-color: var(--bg-subtle-glass);
      border-bottom: 1px solid var(--border-subtle);
    }
    .json-title {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
    }
    .json-body {
      padding: 12px 16px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
      line-height: 1.5;
      color: var(--text-primary);
      max-height: 380px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-all;
    }
  `],
})
export class JsonViewerComponent {
  private readonly _data = signal<any>(null);
  @Input() set data(val: any) {
    this._data.set(val);
  }
  @Input() title?: string;

  readonly copied = signal<boolean>(false);

  readonly formattedJson = computed(() => {
    const d = this._data();
    if (d === undefined || d === null) return 'null';
    try {
      return JSON.stringify(d, null, 2);
    } catch {
      return String(d);
    }
  });

  copyJson(): void {
    navigator.clipboard.writeText(this.formattedJson()).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    });
  }
}
