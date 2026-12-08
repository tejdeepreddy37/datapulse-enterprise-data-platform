import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { IngestionService } from './ingestion.service';
import { ModeService } from './mode.service';
import { IngestionResult, RestApiIngestParams } from '../models/ingestion.model';

describe('IngestionService', () => {
  let service: IngestionService;
  let modeService: ModeService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        IngestionService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(IngestionService);
    modeService = TestBed.inject(ModeService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should return valid IngestionResult in demo mode for CSV ingestion without HTTP calls', () => {
    modeService.setMode('demo');
    const mockFile = new File(['sku,quantity\nSKU-1,10'], 'test.csv', { type: 'text/csv' });

    service.ingestCsv(101, mockFile).subscribe((res: IngestionResult) => {
      expect(res.batch_id).toBeDefined();
      expect(res.source_id).toBe(101);
      expect(res.source_name).toBeDefined();
      expect(res.source_type).toBe('csv');
      expect(res.status).toBe('success');
      expect(res.records_count).toBeGreaterThan(0);
      expect(res.records_stored).toBe(res.records_count);
      expect(Array.isArray(res.records)).toBe(true);
      expect(res.execution_duration_ms).toBeGreaterThan(0);
      expect(res.bytes_received).toBeGreaterThan(0);
      expect(res.extracted_at).toBeDefined();
      expect(res.metadata).toBeDefined();
      expect(res.metadata['file_name']).toBe('test.csv');
    });

    httpTesting.expectNone('/api/v1/sources/101/ingest/csv');
  });

  it('should return valid IngestionResult in demo mode for REST ingestion without HTTP calls', () => {
    modeService.setMode('demo');
    const params: RestApiIngestParams = {
      endpoint_url: 'https://api.shopify.com/orders',
      method: 'POST',
    };

    service.ingestRest(102, params).subscribe((res: IngestionResult) => {
      expect(res.batch_id).toBeDefined();
      expect(res.source_id).toBe(102);
      expect(res.source_type).toBe('rest');
      expect(res.status).toBe('success');
      expect(res.records_count).toBe(2);
      expect(res.records_stored).toBe(2);
      expect(res.metadata['endpoint']).toBe('https://api.shopify.com/orders');
      expect(res.metadata['method']).toBe('POST');
    });

    httpTesting.expectNone('/api/v1/sources/102/ingest/rest');
  });

  it('should dispatch live HTTP request for CSV ingestion in live mode', () => {
    modeService.setMode('live');
    const mockFile = new File(['a,b\n1,2'], 'data.csv', { type: 'text/csv' });

    const mockResponse: IngestionResult = {
      batch_id: 'b123e456-7890-1234-5678-123456789012',
      source_id: 1,
      source_name: 'CSV Source',
      source_type: 'csv',
      status: 'success',
      records_count: 1,
      records_stored: 1,
      records: [{ a: '1', b: '2' }],
      execution_duration_ms: 50.0,
      bytes_received: 8,
      extracted_at: '2026-11-15T10:00:00Z',
      metadata: { delimiter: ',' },
    };

    service.ingestCsv(1, mockFile).subscribe((res) => {
      expect(res.batch_id).toBe('b123e456-7890-1234-5678-123456789012');
      expect(res.records_stored).toBe(1);
    });

    const req = httpTesting.expectOne('/api/v1/sources/1/ingest/csv');
    expect(req.request.method).toBe('POST');
    expect(req.request.body instanceof FormData).toBe(true);
    req.flush(mockResponse);
  });

  it('should dispatch live HTTP request for REST ingestion in live mode', () => {
    modeService.setMode('live');
    const params: RestApiIngestParams = {
      endpoint_url: 'https://api.external.com/items',
      method: 'GET',
    };

    const mockResponse: IngestionResult = {
      batch_id: 'b123e456-7890-1234-5678-123456789013',
      source_id: 2,
      source_name: 'REST Source',
      source_type: 'rest',
      status: 'success',
      records_count: 5,
      records_stored: 5,
      records: [],
      execution_duration_ms: 120.0,
      bytes_received: 512,
      extracted_at: '2026-11-15T10:00:00Z',
      metadata: {},
    };

    service.ingestRest(2, params).subscribe((res) => {
      expect(res.batch_id).toBe('b123e456-7890-1234-5678-123456789013');
    });

    const req = httpTesting.expectOne('/api/v1/sources/2/ingest/rest');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(params);
    req.flush(mockResponse);
  });
});
