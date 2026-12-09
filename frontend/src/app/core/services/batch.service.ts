import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  BatchRead,
  BatchDetailRead,
  BronzeRecordRead,
  BatchLineageResponse,
} from '../models/batch.model';
import { ModeService } from './mode.service';

@Injectable({
  providedIn: 'root',
})
export class BatchService {
  private readonly http = inject(HttpClient);
  private readonly modeService = inject(ModeService);
  private readonly baseUrl = `${environment.apiUrl}/batches`;

  getBatches(
    skip = 0,
    limit = 20,
    sourceId?: number,
    status?: string
  ): Observable<BatchRead[]> {
    if (this.modeService.isDemo()) {
      let filtered = this.modeService.demoBatches;
      if (sourceId !== undefined && sourceId !== null) {
        filtered = filtered.filter((b) => b.source_id === sourceId);
      }
      if (status && status !== 'all') {
        filtered = filtered.filter((b) => b.status === status);
      }
      const list: BatchRead[] = filtered.slice(skip, skip + limit).map((b) => ({
        batch_id: b.batch_id,
        source_id: b.source_id,
        status: b.status,
        records_received: b.records_received,
        records_stored: b.records_stored,
        bytes_received: b.bytes_received,
        started_at: b.started_at,
        completed_at: b.completed_at,
        created_at: b.created_at,
        error_message: b.error_message,
      }));
      return of(list);
    }

    let params = new HttpParams().set('skip', skip).set('limit', limit);
    if (sourceId !== undefined && sourceId !== null) {
      params = params.set('source_id', sourceId);
    }
    if (status && status !== 'all') {
      params = params.set('status', status);
    }
    return this.http.get<BatchRead[]>(this.baseUrl, { params });
  }

  getBatch(batchId: string): Observable<BatchDetailRead> {
    if (this.modeService.isDemo()) {
      const found = this.modeService.demoBatches.find((b) => b.batch_id === batchId);
      return of(found || this.modeService.demoBatches[0]);
    }
    return this.http.get<BatchDetailRead>(`${this.baseUrl}/${batchId}`);
  }

  getBronzeRecords(
    batchId: string,
    skip = 0,
    limit = 50
  ): Observable<BronzeRecordRead[]> {
    if (this.modeService.isDemo()) {
      const filtered = this.modeService.demoBronzeRecords.filter((r) => r.batch_id === batchId);
      return of(filtered.length > 0 ? filtered.slice(skip, skip + limit) : this.modeService.demoBronzeRecords.slice(skip, skip + limit));
    }
    const params = new HttpParams().set('skip', skip).set('limit', limit);
    return this.http.get<BronzeRecordRead[]>(`${this.baseUrl}/${batchId}/records`, {
      params,
    });
  }

  getBatchLineage(
    batchId: string,
    skip = 0,
    limit = 50
  ): Observable<BatchLineageResponse> {
    const params = new HttpParams().set('skip', skip).set('limit', limit);
    return this.http.get<BatchLineageResponse>(`${this.baseUrl}/${batchId}/lineage`, {
      params,
    });
  }
}
