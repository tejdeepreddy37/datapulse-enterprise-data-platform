import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BatchService } from './batch.service';
import { ModeService } from './mode.service';
import { BatchRead, BronzeRecordRead } from '../models/batch.model';

describe('BatchService', () => {
  let service: BatchService;
  let modeService: ModeService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        BatchService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(BatchService);
    modeService = TestBed.inject(ModeService);
    modeService.setMode('live');
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should fetch batches with pagination and status filter', () => {
    const mockBatches: BatchRead[] = [
      {
        batch_id: 'b123e456-7890-1234-5678-123456789012',
        source_id: 1,
        status: 'succeeded',
        records_received: 10,
        records_stored: 10,
        bytes_received: 1024,
        started_at: '2026-11-15T10:00:00Z',
        completed_at: '2026-11-15T10:00:01Z',
        created_at: '2026-11-15T10:00:00Z',
      },
    ];

    service.getBatches(0, 20, 1, 'succeeded').subscribe((data) => {
      expect(data.length).toBe(1);
      expect(data[0].batch_id).toBe('b123e456-7890-1234-5678-123456789012');
    });

    const req = httpTesting.expectOne('/api/v1/batches?skip=0&limit=20&source_id=1&status=succeeded');
    expect(req.request.method).toBe('GET');
    req.flush(mockBatches);
  });

  it('should fetch bronze records for a batch', () => {
    const mockBronze: BronzeRecordRead[] = [
      {
        id: 1,
        batch_id: 'b123e456-7890-1234-5678-123456789012',
        source_id: 1,
        record_index: 0,
        raw_data: { sku: 'PROD-1', price: 99.9 },
        ingested_at: '2026-11-15T10:00:00Z',
      },
    ];

    service.getBronzeRecords('b123e456-7890-1234-5678-123456789012', 0, 50).subscribe((records: BronzeRecordRead[]) => {
      expect(records.length).toBe(1);
      expect(records[0].record_index).toBe(0);
      expect(records[0].raw_data['sku']).toBe('PROD-1');
    });

    const req = httpTesting.expectOne('/api/v1/batches/b123e456-7890-1234-5678-123456789012/records?skip=0&limit=50');
    expect(req.request.method).toBe('GET');
    req.flush(mockBronze);
  });

  it('should return demo batches without http call when in demo mode', () => {
    modeService.setMode('demo');
    service.getBatches().subscribe((batches) => {
      expect(batches.length).toBeGreaterThan(0);
      expect(batches[0].batch_id).toBe('4f9c1b72-a1e4-4d83-9b27-5c308e17001a');
    });
    httpTesting.expectNone('/api/v1/batches');
  });
});
