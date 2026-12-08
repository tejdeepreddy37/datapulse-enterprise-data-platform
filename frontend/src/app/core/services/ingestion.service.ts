import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { IngestionResult, RestApiIngestParams } from '../models/ingestion.model';
import { ModeService } from './mode.service';

@Injectable({
  providedIn: 'root',
})
export class IngestionService {
  private readonly http = inject(HttpClient);
  private readonly modeService = inject(ModeService);
  private readonly baseUrl = `${environment.apiUrl}/sources`;

  ingestCsv(sourceId: number, file: File, delimiter = ','): Observable<IngestionResult> {
    if (this.modeService.isDemo()) {
      const source = this.modeService.demoSources.find((s) => s.id === sourceId) || this.modeService.demoSources[0];
      const records = this.modeService.demoBronzeRecords.map((r) => r.raw_data);
      const demoResult: IngestionResult = {
        batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
        source_id: sourceId,
        source_name: source.name,
        source_type: source.source_type,
        status: 'success',
        records_count: records.length,
        records_stored: records.length,
        records: records,
        execution_duration_ms: 135.2,
        bytes_received: file.size || 18450,
        extracted_at: '2026-11-15T10:14:00Z',
        metadata: {
          file_name: file.name,
          delimiter,
          transport: 'multipart_upload (simulated)',
          checksum: 'sha256:7a9f8c12b...',
        },
      };
      return of(demoResult);
    }

    const formData = new FormData();
    formData.append('file', file, file.name);

    let params = new HttpParams();
    if (delimiter && delimiter !== ',') {
      params = params.set('delimiter', delimiter);
    }

    return this.http.post<IngestionResult>(
      `${this.baseUrl}/${sourceId}/ingest/csv`,
      formData,
      { params }
    );
  }

  ingestRest(sourceId: number, body: RestApiIngestParams): Observable<IngestionResult> {
    if (this.modeService.isDemo()) {
      const source = this.modeService.demoSources.find((s) => s.id === sourceId) || this.modeService.demoSources[1];
      const sampleRecords = [
        { order_id: 'ORD-99120', customer_email: 'buyer@enterprise.corp', order_total: 450.0, currency: 'INR' },
        { order_id: 'ORD-99121', customer_email: 'ops@logistics.corp', order_total: 1250.5, currency: 'EUR' },
      ];
      const demoResult: IngestionResult = {
        batch_id: '8a2d3e91-6f10-4c72-88e5-1d42b904002b',
        source_id: sourceId,
        source_name: source.name,
        source_type: source.source_type,
        status: 'success',
        records_count: sampleRecords.length,
        records_stored: sampleRecords.length,
        records: sampleRecords,
        execution_duration_ms: 210.4,
        bytes_received: 4820,
        extracted_at: '2026-11-15T11:00:00Z',
        metadata: {
          endpoint: body.endpoint_url,
          method: body.method || 'GET',
          status_code: 200,
          headers_redacted: ['Authorization', 'X-Shopify-Token'],
        },
      };
      return of(demoResult);
    }

    return this.http.post<IngestionResult>(
      `${this.baseUrl}/${sourceId}/ingest/rest`,
      body
    );
  }
}
