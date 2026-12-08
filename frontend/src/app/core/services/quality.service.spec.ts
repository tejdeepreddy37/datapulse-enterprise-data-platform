import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QualityService } from './quality.service';
import { ModeService } from './mode.service';
import { QualityRunRead, SilverRecordRead, RejectedRecordRead } from '../models/quality.model';

describe('QualityService', () => {
  let service: QualityService;
  let modeService: ModeService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        QualityService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(QualityService);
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

  it('should process batch and return QualityRunRead', () => {
    const mockRun: QualityRunRead = {
      id: 1,
      run_id: 'q123e456-7890-1234-5678-123456789012',
      batch_id: 'b123e456-7890-1234-5678-123456789012',
      status: 'succeeded',
      records_examined: 100,
      records_valid: 95,
      records_rejected: 5,
      started_at: '2026-11-15T10:00:00Z',
      completed_at: '2026-11-15T10:00:01Z',
      error_message: null,
      summary: { 'price:min_value': 5 },
    };

    service.processBatch('b123e456-7890-1234-5678-123456789012').subscribe((run) => {
      expect(run.records_examined).toBe(100);
      expect(run.records_valid).toBe(95);
      expect(run.records_rejected).toBe(5);
    });

    const req = httpTesting.expectOne('/api/v1/batches/b123e456-7890-1234-5678-123456789012/process');
    expect(req.request.method).toBe('POST');
    req.flush(mockRun);
  });

  it('should fetch silver records for a batch', () => {
    const mockSilver: SilverRecordRead[] = [
      {
        id: 1,
        batch_id: 'b123e456-7890-1234-5678-123456789012',
        bronze_record_id: 10,
        record_index: 0,
        standardized_data: { sku: 'PROD-1', price: 99.9 },
        created_at: '2026-11-15T10:00:00Z',
      },
    ];

    service.getSilverRecords('b123e456-7890-1234-5678-123456789012', 0, 20).subscribe((records: SilverRecordRead[]) => {
      expect(records.length).toBe(1);
      expect(records[0].standardized_data['sku']).toBe('PROD-1');
    });

    const req = httpTesting.expectOne('/api/v1/batches/b123e456-7890-1234-5678-123456789012/silver-records?skip=0&limit=20');
    expect(req.request.method).toBe('GET');
    req.flush(mockSilver);
  });

  it('should fetch rejected records for a batch', () => {
    const mockRejected: RejectedRecordRead[] = [
      {
        id: 1,
        batch_id: 'b123e456-7890-1234-5678-123456789012',
        bronze_record_id: 11,
        record_index: 1,
        rejection_reasons: [
          {
            field: 'price',
            error_code: 'min_value',
            message: 'Must be >= 0',
            original_value: -10,
          },
        ],
        rejected_at: '2026-11-15T10:00:00Z',
      },
    ];

    service.getRejectedRecords('b123e456-7890-1234-5678-123456789012', 0, 20).subscribe((records: RejectedRecordRead[]) => {
      expect(records.length).toBe(1);
      expect(records[0].rejection_reasons[0].field).toBe('price');
    });

    const req = httpTesting.expectOne('/api/v1/batches/b123e456-7890-1234-5678-123456789012/rejected-records?skip=0&limit=20');
    expect(req.request.method).toBe('GET');
    req.flush(mockRejected);
  });

  it('should return demo quality runs without http call when in demo mode', () => {
    modeService.setMode('demo');
    service.processBatch('4f9c1b72-a1e4-4d83-9b27-5c308e17001a').subscribe((run) => {
      expect(run.status).toBe('succeeded');
      expect(run.records_examined).toBe(500);
    });
    httpTesting.expectNone('/api/v1/batches/4f9c1b72-a1e4-4d83-9b27-5c308e17001a/process');
  });
});
