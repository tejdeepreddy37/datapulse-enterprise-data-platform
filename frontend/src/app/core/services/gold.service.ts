import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  GoldInventoryItem,
  GoldInventoryResponse,
  GoldProcessingRun,
  GoldRunsResponse,
  GoldSalesResponse,
  GoldSupplierResponse,
  GoldWatermark,
} from '../models/gold.model';
import { ModeService } from './mode.service';

@Injectable({
  providedIn: 'root',
})
export class GoldService {
  private readonly http = inject(HttpClient);
  private readonly modeService = inject(ModeService);
  private readonly apiUrl = environment.apiUrl;

  processSource(sourceId: number, lookbackWindow: number = 0): Observable<GoldProcessingRun> {
    if (this.modeService.isDemo()) {
      const mockRun: GoldProcessingRun = {
        id: Math.floor(Math.random() * 1000) + 50,
        run_id: 'a8e41c90-7d32-4e9a-8b14-9988ff776601',
        source_id: sourceId,
        batch_id: null,
        status: 'succeeded',
        records_considered: 120,
        records_inserted: 110,
        records_updated: 10,
        records_skipped: 0,
        records_failed: 0,
        watermark_before: 2850,
        watermark_after: 2970,
        started_at: new Date(Date.now() - 30000).toISOString(),
        completed_at: new Date().toISOString(),
        error_message: null,
      };
      return of(mockRun);
    }

    return this.http.post<GoldProcessingRun>(
      `${this.apiUrl}/sources/${sourceId}/gold/process`,
      { lookback_window: lookbackWindow }
    );
  }

  processBatch(batchId: string | number): Observable<GoldProcessingRun> {
    if (this.modeService.isDemo()) {
      const mockRun: GoldProcessingRun = {
        id: Math.floor(Math.random() * 1000) + 50,
        run_id: 'c1b49a21-9e88-4f12-a7d5-223344556677',
        source_id: 101,
        batch_id: typeof batchId === 'number' ? batchId : 1,
        status: 'succeeded',
        records_considered: 25,
        records_inserted: 22,
        records_updated: 3,
        records_skipped: 0,
        records_failed: 0,
        watermark_before: 1980,
        watermark_after: 2005,
        started_at: new Date(Date.now() - 15000).toISOString(),
        completed_at: new Date().toISOString(),
        error_message: null,
      };
      return of(mockRun);
    }

    return this.http.post<GoldProcessingRun>(
      `${this.apiUrl}/batches/${batchId}/gold/process`,
      {}
    );
  }

  getRuns(
    sourceId?: number,
    status?: string,
    skip: number = 0,
    limit: number = 50
  ): Observable<GoldRunsResponse> {
    if (this.modeService.isDemo()) {
      let filtered = [...this.modeService.demoGoldRuns];
      if (sourceId !== undefined && sourceId !== null) {
        filtered = filtered.filter((r) => r.source_id === sourceId);
      }
      if (status) {
        filtered = filtered.filter((r) => r.status === status);
      }
      return of({
        runs: filtered.slice(skip, skip + limit),
        total: filtered.length,
        skip,
        limit,
      });
    }

    let params = new HttpParams().set('skip', skip).set('limit', limit);
    if (sourceId !== undefined && sourceId !== null) {
      params = params.set('source_id', sourceId);
    }
    if (status) {
      params = params.set('status', status);
    }

    return this.http.get<GoldRunsResponse>(`${this.apiUrl}/gold/runs`, { params });
  }

  getRun(runId: string): Observable<GoldProcessingRun> {
    if (this.modeService.isDemo()) {
      const found = this.modeService.demoGoldRuns.find((r) => r.run_id === runId) || this.modeService.demoGoldRuns[0];
      return of(found);
    }

    return this.http.get<GoldProcessingRun>(`${this.apiUrl}/gold/runs/${runId}`);
  }

  getWatermarks(): Observable<GoldWatermark[]> {
    if (this.modeService.isDemo()) {
      return of(this.modeService.demoGoldWatermarks);
    }

    return this.http.get<GoldWatermark[]>(`${this.apiUrl}/gold/watermarks`);
  }

  getWatermarkForSource(sourceId: number): Observable<GoldWatermark> {
    if (this.modeService.isDemo()) {
      const found = this.modeService.demoGoldWatermarks.find((w) => w.source_id === sourceId) || {
        id: 1,
        source_id: sourceId,
        last_processed_silver_id: 1980,
        records_processed_total: 1980,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      return of(found);
    }

    return this.http.get<GoldWatermark>(`${this.apiUrl}/gold/watermarks/${sourceId}`);
  }

  getInventory(params?: {
    warehouse?: string;
    sku?: string;
    source_id?: number;
    skip?: number;
    limit?: number;
  }): Observable<GoldInventoryResponse> {
    if (this.modeService.isDemo()) {
      let filtered = [...this.modeService.demoGoldInventory];
      if (params?.warehouse) {
        filtered = filtered.filter((i) => i.warehouse === params.warehouse);
      }
      if (params?.sku) {
        const query = params.sku.toLowerCase();
        filtered = filtered.filter((i) => i.sku.toLowerCase().includes(query));
      }
      if (params?.source_id !== undefined && params?.source_id !== null) {
        filtered = filtered.filter((i) => i.source_id === params.source_id);
      }
      const skip = params?.skip ?? 0;
      const limit = params?.limit ?? 50;
      return of({
        items: filtered.slice(skip, skip + limit),
        total: filtered.length,
        skip,
        limit,
      });
    }

    let httpParams = new HttpParams();
    if (params?.skip !== undefined) httpParams = httpParams.set('skip', params.skip);
    if (params?.limit !== undefined) httpParams = httpParams.set('limit', params.limit);
    if (params?.warehouse) httpParams = httpParams.set('warehouse', params.warehouse);
    if (params?.sku) httpParams = httpParams.set('sku', params.sku);
    if (params?.source_id !== undefined && params?.source_id !== null) {
      httpParams = httpParams.set('source_id', params.source_id);
    }

    return this.http.get<GoldInventoryResponse>(`${this.apiUrl}/gold/inventory`, {
      params: httpParams,
    });
  }

  getSupplierPerformance(): Observable<GoldSupplierResponse> {
    if (this.modeService.isDemo()) {
      return of({
        items: this.modeService.demoGoldSupplierPerformance,
        total: this.modeService.demoGoldSupplierPerformance.length,
      });
    }

    return this.http.get<GoldSupplierResponse>(`${this.apiUrl}/gold/supplier-performance`);
  }

  getSalesAnalytics(params?: {
    sku?: string;
    source_id?: number;
    skip?: number;
    limit?: number;
  }): Observable<GoldSalesResponse> {
    if (this.modeService.isDemo()) {
      let filtered = [...this.modeService.demoGoldSalesSummary];
      if (params?.sku) {
        const query = params.sku.toLowerCase();
        filtered = filtered.filter((s) => s.sku.toLowerCase().includes(query));
      }
      if (params?.source_id !== undefined && params?.source_id !== null) {
        filtered = filtered.filter((s) => s.source_id === params.source_id);
      }
      const skip = params?.skip ?? 0;
      const limit = params?.limit ?? 50;
      return of({
        items: filtered.slice(skip, skip + limit),
        total: filtered.length,
        skip,
        limit,
      });
    }

    let httpParams = new HttpParams();
    if (params?.skip !== undefined) httpParams = httpParams.set('skip', params.skip);
    if (params?.limit !== undefined) httpParams = httpParams.set('limit', params.limit);
    if (params?.sku) httpParams = httpParams.set('sku', params.sku);
    if (params?.source_id !== undefined && params?.source_id !== null) {
      httpParams = httpParams.set('source_id', params.source_id);
    }

    return this.http.get<GoldSalesResponse>(`${this.apiUrl}/gold/sales-analytics`, {
      params: httpParams,
    });
  }
}
