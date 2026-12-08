import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DashboardComponent } from './dashboard.component';
import { ModeService } from '../../core/services/mode.service';
import { HealthService } from '../../core/services/health.service';
import { SourceService } from '../../core/services/source.service';
import { BatchService } from '../../core/services/batch.service';
import { QualityService } from '../../core/services/quality.service';
import { DataSource } from '../../core/models/source.model';
import { BatchRead } from '../../core/models/batch.model';
import { SilverRecordRead, RejectedRecordRead } from '../../core/models/quality.model';

describe('DashboardComponent — Comprehensive Integration Audit', () => {
  let component: DashboardComponent;
  let fixture: ComponentFixture<DashboardComponent>;
  let modeService: ModeService;
  let healthService: HealthService;
  let sourceService: SourceService;
  let batchService: BatchService;
  let qualityService: QualityService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ModeService,
        HealthService,
        SourceService,
        BatchService,
        QualityService,
      ],
    }).compileComponents();

    modeService = TestBed.inject(ModeService);
    healthService = TestBed.inject(HealthService);
    sourceService = TestBed.inject(SourceService);
    batchService = TestBed.inject(BatchService);
    qualityService = TestBed.inject(QualityService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  // 4. Demo Mode with deterministic sample data
  describe('Demo Mode with deterministic sample data', () => {
    beforeEach(() => {
      modeService.setMode('demo');
      fixture = TestBed.createComponent(DashboardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should initialize and load demo metrics deterministically', () => {
      expect(component).toBeTruthy();
      expect(component.modeService.isDemo()).toBe(true);
      expect(component.isDbUnavailable()).toBe(false);

      // 4 sources (3 active, 1 inactive)
      expect(component.totalSourcesCount()).toBe(4);
      expect(component.activeSourcesCount()).toBe(3);

      // 5 batches (3 succeeded, 1 running, 1 failed)
      expect(component.totalBatchesCount()).toBe(5);
      expect(component.succeededBatchesCount()).toBe(3);
      expect(component.runningBatchesCount()).toBe(1);
      expect(component.failedBatchesCount()).toBe(1);

      // Records
      expect(component.totalRecordsReceived()).toBe(2890);
      expect(component.totalRecordsStored()).toBe(2850);
      expect(component.totalSilverRecords()).toBe(1980);
      expect(component.totalRejectedRecords()).toBe(70);
    });

    it('should enforce Reconciliation Theorem E = V + R (2,050 = 1,980 + 70)', () => {
      const examined = component.totalSilverRecords() + component.totalRejectedRecords();
      expect(examined).toBe(2050);
      expect(component.totalSilverRecords()).toBe(1980);
      expect(component.totalRejectedRecords()).toBe(70);
      expect(component.qualityYieldPct()).toBe('96.6');
    });

    it('should calculate exact donut chart arc lengths in Demo Mode', () => {
      const succeededArc = component.succeededArcLength();
      const runningArc = component.runningArcLength();
      const failedArc = component.failedArcLength();

      expect(succeededArc).toBeCloseTo(143.25, 1);
      expect(runningArc).toBeCloseTo(47.75, 1);
      expect(failedArc).toBeCloseTo(47.75, 1);
      expect(succeededArc + runningArc + failedArc).toBeCloseTo(238.76, 1);
    });

    it('should calculate Medallion Partitioning arc lengths in Demo Mode', () => {
      const silverArc = component.silverArcLength();
      const quarantineArc = component.quarantineArcLength();

      expect(silverArc).toBeCloseTo(230.61, 1);
      expect(quarantineArc).toBeCloseTo(8.15, 1);
      expect(silverArc + quarantineArc).toBeCloseTo(238.76, 1);
    });

    it('should populate 5 volume stats and 7 rejection reasons totaling 70', () => {
      expect(component.batchVolumeStats().length).toBe(5);
      expect(component.rejectionReasonStats().length).toBe(7);
      const sumViolations = component.rejectionReasonStats().reduce((sum, r) => sum + r.count, 0);
      expect(sumViolations).toBe(70);
    });
  });

  // 1. Live Mode with successful API responses
  describe('Live Mode with successful API responses', () => {
    const mockSources: DataSource[] = [
      { id: 1, name: 'Live ERP Connector', source_type: 'csv', is_active: true, created_at: '2026-11-15T00:00:00Z', validation_config: null },
      { id: 2, name: 'Live Webhook Connector', source_type: 'rest', is_active: false, created_at: '2026-11-15T00:00:00Z', validation_config: null },
    ];

    const mockBatches: BatchRead[] = [
      {
        batch_id: 'live-batch-001',
        source_id: 1,
        status: 'succeeded',
        records_received: 100,
        records_stored: 100,
        bytes_received: 2048,
        started_at: '2026-11-15T01:00:00Z',
        completed_at: '2026-11-15T01:01:00Z',
        created_at: '2026-11-15T01:00:00Z',
      },
    ];

    const mockSilver: SilverRecordRead[] = Array(90).fill(null).map((_, i) => ({
      id: i + 1,
      batch_id: 'live-batch-001',
      bronze_record_id: i + 1,
      record_index: i,
      standardized_data: { sku: `SKU-${i}`, qty: 10 },
      created_at: '2026-11-15T01:01:00Z',
    }));

    const mockRejected: RejectedRecordRead[] = Array(10).fill(null).map((_, i) => ({
      id: i + 1,
      batch_id: 'live-batch-001',
      bronze_record_id: i + 91,
      record_index: i + 90,
      rejection_reasons: [{ field: 'price', error_code: 'min_value', message: 'Price must be >= 0', original_value: -5 }],
      rejected_at: '2026-11-15T01:01:00Z',
    }));

    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(healthService, 'getDatabaseHealth').mockReturnValue(
        of({ status: 'healthy', database: 'connected', environment: 'production', timestamp: new Date().toISOString() })
      );
      vi.spyOn(sourceService, 'getSources').mockReturnValue(of(mockSources));
      vi.spyOn(batchService, 'getBatches').mockReturnValue(of(mockBatches));
      vi.spyOn(qualityService, 'getSilverRecords').mockReturnValue(of(mockSilver));
      vi.spyOn(qualityService, 'getRejectedRecords').mockReturnValue(of(mockRejected));

      fixture = TestBed.createComponent(DashboardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should derive all metrics purely from live API responses', () => {
      expect(component.modeService.isDemo()).toBe(false);
      expect(component.isDbUnavailable()).toBe(false);

      expect(component.totalSourcesCount()).toBe(2);
      expect(component.activeSourcesCount()).toBe(1);

      expect(component.totalBatchesCount()).toBe(1);
      expect(component.succeededBatchesCount()).toBe(1);
      expect(component.runningBatchesCount()).toBe(0);
      expect(component.failedBatchesCount()).toBe(0);

      expect(component.totalRecordsReceived()).toBe(100);
      expect(component.totalRecordsStored()).toBe(100);
      expect(component.totalSilverRecords()).toBe(90);
      expect(component.totalRejectedRecords()).toBe(10);
      expect(component.qualityYieldPct()).toBe('90.0');

      // Reconciliation invariant in live mode: 100 = 90 + 10
      expect(component.totalSilverRecords() + component.totalRejectedRecords()).toBe(100);
    });
  });

  // 2. Live Mode with API offline & 7. No demo data leaking into Live Mode
  describe('Live Mode with API offline', () => {
    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(healthService, 'getDatabaseHealth').mockReturnValue(
        throwError(() => new Error('API Offline / Network Error'))
      );
      vi.spyOn(sourceService, 'getSources').mockReturnValue(
        throwError(() => new Error('API Offline'))
      );
      vi.spyOn(batchService, 'getBatches').mockReturnValue(
        throwError(() => new Error('API Offline'))
      );

      fixture = TestBed.createComponent(DashboardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should display honest zero states and never leak demo data when API is offline', () => {
      expect(component.modeService.isDemo()).toBe(false);
      expect(component.isDbUnavailable()).toBe(true);

      // Must be zero, never 2890, 2850, 1980, 70
      expect(component.totalSourcesCount()).toBe(0);
      expect(component.activeSourcesCount()).toBe(0);
      expect(component.totalBatchesCount()).toBe(0);
      expect(component.succeededBatchesCount()).toBe(0);
      expect(component.runningBatchesCount()).toBe(0);
      expect(component.failedBatchesCount()).toBe(0);
      expect(component.totalRecordsReceived()).toBe(0);
      expect(component.totalRecordsStored()).toBe(0);
      expect(component.totalSilverRecords()).toBe(0);
      expect(component.totalRejectedRecords()).toBe(0);

      expect(component.batchVolumeStats().length).toBe(0);
      expect(component.rejectionReasonStats().length).toBe(0);
      expect(component.batchTableRows().length).toBe(0);
    });
  });

  // 3. Live Mode with database unavailable
  describe('Live Mode with database unavailable', () => {
    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(healthService, 'getDatabaseHealth').mockReturnValue(
        of({ status: 'unhealthy', database: 'disconnected', environment: 'production', timestamp: new Date().toISOString() })
      );
      vi.spyOn(sourceService, 'getSources').mockReturnValue(of([]));
      vi.spyOn(batchService, 'getBatches').mockReturnValue(of([]));

      fixture = TestBed.createComponent(DashboardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should mark isDbUnavailable as true and keep all metrics at zero', () => {
      expect(component.modeService.isDemo()).toBe(false);
      expect(component.isDbUnavailable()).toBe(true);
      expect(component.totalSourcesCount()).toBe(0);
      expect(component.totalBatchesCount()).toBe(0);
    });
  });

  // 9. Empty API responses
  describe('Live Mode with empty API responses', () => {
    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(healthService, 'getDatabaseHealth').mockReturnValue(
        of({ status: 'healthy', database: 'connected', environment: 'production', timestamp: new Date().toISOString() })
      );
      vi.spyOn(sourceService, 'getSources').mockReturnValue(of([]));
      vi.spyOn(batchService, 'getBatches').mockReturnValue(of([]));

      fixture = TestBed.createComponent(DashboardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should render clean zero states and empty indicators', () => {
      expect(component.totalSourcesCount()).toBe(0);
      expect(component.totalBatchesCount()).toBe(0);
      expect(component.succeededArcLength()).toBe(0);
      expect(component.runningArcLength()).toBe(0);
      expect(component.failedArcLength()).toBe(0);
      expect(component.silverArcLength()).toBe(0);
      expect(component.quarantineArcLength()).toBe(0);
      expect(component.qualityYieldPct()).toBe('100.0');
    });
  });

  // 5. Switching Demo -> Live, 6. Switching Live -> Demo, 8. No stale live data in Demo Mode
  describe('Mode switching lifecycle (Demo -> Live -> Demo)', () => {
    it('should seamlessly switch modes and eliminate stale cross-mode data', () => {
      modeService.setMode('demo');
      fixture = TestBed.createComponent(DashboardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      // Starts in demo
      expect(component.modeService.isDemo()).toBe(true);
      expect(component.totalRecordsReceived()).toBe(2890);
      expect(component.totalSourcesCount()).toBe(4);

      // Mock live responses for switch
      vi.spyOn(healthService, 'getDatabaseHealth').mockReturnValue(
        of({ status: 'healthy', database: 'connected', environment: 'production', timestamp: new Date().toISOString() })
      );
      vi.spyOn(sourceService, 'getSources').mockReturnValue(of([]));
      vi.spyOn(batchService, 'getBatches').mockReturnValue(of([]));

      // Switch to Live: must clear demo data
      modeService.setMode('live');
      fixture.detectChanges();

      expect(component.modeService.isDemo()).toBe(false);
      expect(component.totalRecordsReceived()).toBe(0);
      expect(component.totalSourcesCount()).toBe(0);
      expect(component.totalBatchesCount()).toBe(0);
      expect(component.batchVolumeStats().length).toBe(0);

      // Switch back to Demo: must restore demo data
      modeService.setMode('demo');
      fixture.detectChanges();

      expect(component.modeService.isDemo()).toBe(true);
      expect(component.totalRecordsReceived()).toBe(2890);
      expect(component.totalSourcesCount()).toBe(4);
      expect(component.totalBatchesCount()).toBe(5);
    });
  });

  // 10. API errors and retry/refresh behaviour
  describe('API error and retry behaviour', () => {
    it('should recover when loadDashboardData is called after an initial failure', () => {
      modeService.setMode('live');
      const healthSpy = vi.spyOn(healthService, 'getDatabaseHealth');
      const sourcesSpy = vi.spyOn(sourceService, 'getSources');
      const batchesSpy = vi.spyOn(batchService, 'getBatches');

      // 1. Initial failure
      healthSpy.mockReturnValue(throwError(() => new Error('Down')));
      sourcesSpy.mockReturnValue(throwError(() => new Error('Down')));
      batchesSpy.mockReturnValue(throwError(() => new Error('Down')));

      fixture = TestBed.createComponent(DashboardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(component.isDbUnavailable()).toBe(true);
      expect(component.totalSourcesCount()).toBe(0);

      // 2. Recovery on refresh
      healthSpy.mockReturnValue(of({ status: 'healthy', database: 'connected', environment: 'production', timestamp: new Date().toISOString() }));
      sourcesSpy.mockReturnValue(of([
        { id: 10, name: 'Recovered Source', source_type: 'csv', is_active: true, created_at: '2026-11-15T00:00:00Z', validation_config: null }
      ]));
      batchesSpy.mockReturnValue(of([]));

      component.loadDashboardData();
      fixture.detectChanges();

      expect(component.isDbUnavailable()).toBe(false);
      expect(component.totalSourcesCount()).toBe(1);
      expect(component.activeSourcesCount()).toBe(1);
    });
  });
});
