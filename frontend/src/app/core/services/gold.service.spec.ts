import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { GoldService } from './gold.service';
import { ModeService } from './mode.service';
import {
  GoldInventoryResponse,
  GoldSupplierResponse,
  GoldProcessingRun,
} from '../models/gold.model';

describe('GoldService', () => {
  let service: GoldService;
  let modeService: ModeService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        GoldService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(GoldService);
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

  it('should fetch inventory in live mode', () => {
    const mockResp: GoldInventoryResponse = {
      items: [
        {
          id: 1,
          source_id: 1,
          warehouse: 'WH-US-EAST',
          sku: 'SKU-A100',
          product_name: 'Industrial Widget Alpha',
          available_quantity: 120,
          unit_price: 24.5,
          total_value: 2940.0,
          last_silver_record_id: 6,
          batch_id: 101,
          last_updated_at: '2026-11-15T12:00:00Z',
        },
      ],
      total: 1,
      skip: 0,
      limit: 50,
    };

    service.getInventory({ skip: 0, limit: 50, warehouse: 'WH-US-EAST' }).subscribe((res) => {
      expect(res.total).toBe(1);
      expect(res.items[0].sku).toBe('SKU-A100');
    });

    const req = httpTesting.expectOne('/api/v1/gold/inventory?skip=0&limit=50&warehouse=WH-US-EAST');
    expect(req.request.method).toBe('GET');
    req.flush(mockResp);
  });

  it('should return demo inventory in demo mode', () => {
    modeService.setMode('demo');
    service.getInventory().subscribe((res) => {
      expect(res.items.length).toBeGreaterThan(0);
      expect(res.items[0].warehouse).toBeDefined();
    });
  });

  it('should fetch supplier performance in live mode', () => {
    const mockResp: GoldSupplierResponse = {
      items: [
        {
          id: 1,
          source_id: 1,
          source_name: 'Apex Industrial Parts',
          total_records: 6,
          valid_records: 3,
          rejected_records: 3,
          quality_pass_rate: 50.0,
          last_processed_at: '2026-11-15T12:00:00Z',
        },
      ],
      total: 1,
    };

    service.getSupplierPerformance().subscribe((res) => {
      expect(res.total).toBe(1);
      expect(res.items[0].quality_pass_rate).toBe(50.0);
    });

    const req = httpTesting.expectOne('/api/v1/gold/supplier-performance');
    expect(req.request.method).toBe('GET');
    req.flush(mockResp);
  });

  it('should trigger source incremental process in live mode', () => {
    const mockResult: GoldProcessingRun = {
      id: 1,
      run_id: 'run-1234',
      source_id: 1,
      batch_id: null,
      status: 'succeeded',
      records_considered: 6,
      records_inserted: 3,
      records_updated: 3,
      records_skipped: 0,
      records_failed: 0,
      watermark_before: 0,
      watermark_after: 6,
      started_at: '2026-11-15T12:00:00Z',
      completed_at: '2026-11-15T12:00:02Z',
      error_message: null,
    };

    service.processSource(1, 0).subscribe((res) => {
      expect(res.run_id).toBe('run-1234');
      expect(res.records_inserted).toBe(3);
    });

    const req = httpTesting.expectOne('/api/v1/sources/1/gold/process');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ lookback_window: 0 });
    req.flush(mockResult);
  });
});
