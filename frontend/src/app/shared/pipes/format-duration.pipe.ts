import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'formatDuration',
  standalone: true,
})
export class FormatDurationPipe implements PipeTransform {
  transform(durationMs: number | null | undefined): string {
    if (durationMs === null || durationMs === undefined || isNaN(durationMs)) return '0 ms';
    if (durationMs < 1000) {
      return `${durationMs.toFixed(1)} ms`;
    }
    const seconds = durationMs / 1000;
    if (seconds < 60) {
      return `${seconds.toFixed(2)} s`;
    }
    const minutes = Math.floor(seconds / 60);
    const remainingSecs = Math.round(seconds % 60);
    return `${minutes}m ${remainingSecs}s`;
  }
}
