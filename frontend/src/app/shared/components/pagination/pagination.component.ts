import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-pagination',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="pagination-bar">
      <div class="pagination-info">
        Showing <strong>{{ currentStart }}</strong> to <strong>{{ currentEnd }}</strong>
        <span *ngIf="total !== undefined && total !== null"> of <strong>{{ total }}</strong></span>
      </div>
      <div class="pagination-actions">
        <button
          class="btn btn-outline btn-sm"
          [disabled]="skip === 0"
          (click)="onPrevious()"
        >
          Previous
        </button>
        <button
          class="btn btn-outline btn-sm"
          [disabled]="!hasMore"
          (click)="onNext()"
        >
          Next
        </button>
      </div>
    </div>
  `,
  styles: [`
    .pagination-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 16px;
      background: var(--bg-card);
      border-top: 1px solid var(--border-subtle);
      font-size: 13px;
    }
    .pagination-info {
      color: var(--text-muted);
    }
    .pagination-info strong {
      color: var(--text-primary);
    }
    .pagination-actions {
      display: flex;
      gap: 8px;
    }
  `],
})
export class PaginationComponent {
  @Input() skip = 0;
  @Input() limit = 20;
  @Input() count = 0;
  @Input() total?: number;
  @Input() hasMore = false;
  @Output() skipChange = new EventEmitter<number>();

  get currentStart(): number {
    if (this.count === 0) return 0;
    return this.skip + 1;
  }

  get currentEnd(): number {
    return this.skip + this.count;
  }

  onPrevious(): void {
    const nextSkip = Math.max(0, this.skip - this.limit);
    this.skipChange.emit(nextSkip);
  }

  onNext(): void {
    if (this.hasMore) {
      this.skipChange.emit(this.skip + this.limit);
    }
  }
}
