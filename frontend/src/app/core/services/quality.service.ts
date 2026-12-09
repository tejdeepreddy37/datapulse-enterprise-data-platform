import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  QualityRunRead,
  SilverRecordRead,
  RejectedRecordRead,
} from '../models/quality.model';
import { ModeService } from './mode.service';

@Injectable({
  providedIn: 'root',
})
export class QualityService {
  private readonly http = inject(HttpClient);
  private readonly modeService = inject(ModeService);
  private readonly apiUrl = environment.apiUrl;

  processBatch(batchId: string): Observable<QualityRunRead> {
    if (this.modeService.isDemo()) {
      const run = this.modeService.demoQualityRuns[batchId] || this.modeService.demoQualityRuns['4f9c1b72-a1e4-4d83-9b27-5c308e17001a'];
      return of(run);
    }
    return this.http.post<QualityRunRead>(
      `${this.apiUrl}/batches/${batchId}/process`,
      {}
    );
  }

  getQualityRuns(
    skip = 0,
    limit = 20,
    batchId?: string,
    status?: string
  ): Observable<QualityRunRead[]> {
    if (this.modeService.isDemo()) {
      let runs = Object.values(this.modeService.demoQualityRuns);
      if (batchId) {
        runs = runs.filter((r) => r.batch_id === batchId);
      }
      if (status) {
        runs = runs.filter((r) => r.status === status);
      }
      return of(runs.slice(skip, skip + limit));
    }
    let params = new HttpParams().set('skip', skip).set('limit', limit);
    if (batchId) {
      params = params.set('batch_id', batchId);
    }
    if (status) {
      params = params.set('status', status);
    }
    return this.http.get<QualityRunRead[]>(`${this.apiUrl}/quality-runs`, {
      params,
    });
  }

  getAllRejectedRecords(
    skip = 0,
    limit = 50,
    batchId?: string
  ): Observable<RejectedRecordRead[]> {
    if (this.modeService.isDemo()) {
      let records = this.modeService.demoRejectedRecords;
      if (batchId) {
        records = records.filter((r) => r.batch_id === batchId);
      }
      return of(records.slice(skip, skip + limit));
    }
    let params = new HttpParams().set('skip', skip).set('limit', limit);
    if (batchId) {
      params = params.set('batch_id', batchId);
    }
    return this.http.get<RejectedRecordRead[]>(`${this.apiUrl}/rejected-records`, {
      params,
    });
  }

  getQualityRun(runId: string): Observable<QualityRunRead> {
    if (this.modeService.isDemo()) {
      const runs = Object.values(this.modeService.demoQualityRuns);
      const found = runs.find((r) => r.run_id === runId) || runs[0];
      return of(found);
    }
    return this.http.get<QualityRunRead>(`${this.apiUrl}/quality-runs/${runId}`);
  }

  getSilverRecords(
    batchId: string,
    skip = 0,
    limit = 50
  ): Observable<SilverRecordRead[]> {
    if (this.modeService.isDemo()) {
      const filtered = this.modeService.demoSilverRecords.filter((r) => r.batch_id === batchId);
      return of(filtered.length > 0 ? filtered.slice(skip, skip + limit) : this.modeService.demoSilverRecords.slice(skip, skip + limit));
    }
    const params = new HttpParams().set('skip', skip).set('limit', limit);
    return this.http.get<SilverRecordRead[]>(
      `${this.apiUrl}/batches/${batchId}/silver-records`,
      { params }
    );
  }

  getRejectedRecords(
    batchId: string,
    skip = 0,
    limit = 50
  ): Observable<RejectedRecordRead[]> {
    if (this.modeService.isDemo()) {
      const filtered = this.modeService.demoRejectedRecords.filter((r) => r.batch_id === batchId);
      return of(filtered.length > 0 ? filtered.slice(skip, skip + limit) : this.modeService.demoRejectedRecords.slice(skip, skip + limit));
    }
    const params = new HttpParams().set('skip', skip).set('limit', limit);
    return this.http.get<RejectedRecordRead[]>(
      `${this.apiUrl}/batches/${batchId}/rejected-records`,
      { params }
    );
  }

  getRejectedRecord(recordId: number): Observable<RejectedRecordRead> {
    if (this.modeService.isDemo()) {
      const found = this.modeService.demoRejectedRecords.find((r) => r.id === recordId) || this.modeService.demoRejectedRecords[0];
      return of(found);
    }
    return this.http.get<RejectedRecordRead>(
      `${this.apiUrl}/rejected-records/${recordId}`
    );
  }
}
