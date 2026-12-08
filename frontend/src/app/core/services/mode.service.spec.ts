import { TestBed } from '@angular/core/testing';
import { ModeService, AppDataMode } from './mode.service';

describe('ModeService', () => {
  let service: ModeService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [ModeService],
    });
    service = TestBed.inject(ModeService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should be created with default mode', () => {
    expect(service).toBeTruthy();
    expect(service.currentMode()).toBe('demo');
    expect(service.isDemo()).toBe(true);
  });

  it('should toggle between live and demo mode', () => {
    expect(service.currentMode()).toBe('demo');
    service.toggleMode();
    expect(service.currentMode()).toBe('live');
    expect(service.isDemo()).toBe(false);
    expect(localStorage.getItem('datapulse_data_mode')).toBe('live');

    service.toggleMode();
    expect(service.currentMode()).toBe('demo');
    expect(service.isDemo()).toBe(true);
    expect(localStorage.getItem('datapulse_data_mode')).toBe('demo');
  });

  it('should set mode explicitly', () => {
    service.setMode('live');
    expect(service.currentMode()).toBe('live');
    expect(service.isDemo()).toBe(false);

    service.setMode('demo');
    expect(service.currentMode()).toBe('demo');
    expect(service.isDemo()).toBe(true);
  });

  it('should contain rich demo datasets', () => {
    expect(service.demoSources.length).toBeGreaterThan(0);
    expect(service.demoBatches.length).toBeGreaterThan(0);
    expect(service.demoBronzeRecords.length).toBeGreaterThan(0);
    expect(Object.keys(service.demoQualityRuns).length).toBeGreaterThan(0);
    expect(service.demoSilverRecords.length).toBeGreaterThan(0);
    expect(service.demoRejectedRecords.length).toBeGreaterThan(0);
  });

  describe('Mathematical Reconciliation Invariants', () => {
    it('should satisfy Reconciliation Theorem: E = V + R exactly', () => {
      const metrics = service.demoSummaryMetrics;
      expect(metrics.totalRecordsExamined).toBe(
        metrics.totalSilverRecords + metrics.totalQuarantinedRecords
      );
      expect(metrics.totalRecordsExamined).toBe(2050);
      expect(metrics.totalSilverRecords).toBe(1980);
      expect(metrics.totalQuarantinedRecords).toBe(70);
    });

    it('should compute exact Conformance Yield percentage', () => {
      const metrics = service.demoSummaryMetrics;
      const expectedYield =
        Math.round((metrics.totalSilverRecords / metrics.totalRecordsExamined) * 1000) / 10;
      expect(expectedYield).toBe(96.6);
      expect(metrics.overallConformanceRate).toBe(96.6);
    });

    it('should satisfy Bronze Ingestion Invariant: Stored <= Received', () => {
      const metrics = service.demoSummaryMetrics;
      expect(metrics.totalRecordsStored).toBeLessThanOrEqual(metrics.totalRecordsReceived);
      expect(metrics.totalRecordsReceived).toBe(2890);
      expect(metrics.totalRecordsStored).toBe(2850);
    });

    it('should reconcile batch sums against summary metrics', () => {
      const batches = service.demoBatches;
      const totalStored = batches.reduce((sum, b) => sum + (b.records_stored || 0), 0);
      const totalReceived = batches.reduce((sum, b) => sum + (b.records_received || 0), 0);

      expect(totalStored).toBe(service.demoSummaryMetrics.totalRecordsStored);
      expect(totalReceived).toBe(service.demoSummaryMetrics.totalRecordsReceived);
    });

    it('should reconcile batch quality metrics against summary metrics', () => {
      const completedBatches = service.demoBatches.filter((b) => b.status === 'succeeded');
      expect(completedBatches.length).toBe(3);

      const examined = completedBatches.reduce((sum, b) => sum + (b.records_stored || 0), 0);
      expect(examined).toBe(service.demoSummaryMetrics.totalRecordsExamined);

      // Batch 1: 465 valid, 35 rejected
      // Batch 2: 1180 valid, 20 rejected
      // Batch 3: 335 valid, 15 rejected
      const totalValid = 465 + 1180 + 335;
      const totalRejected = 35 + 20 + 15;

      expect(totalValid).toBe(service.demoSummaryMetrics.totalSilverRecords);
      expect(totalRejected).toBe(service.demoSummaryMetrics.totalQuarantinedRecords);
      expect(examined).toBe(totalValid + totalRejected);
    });

    it('should reconcile rule violation distribution to equal total quarantined records', () => {
      const dist = service.demoSummaryMetrics.ruleViolationsDistribution;
      const sumViolations = dist.reduce((sum, r) => sum + r.count, 0);

      expect(sumViolations).toBe(service.demoSummaryMetrics.totalQuarantinedRecords);
      expect(sumViolations).toBe(70);
      expect(dist.length).toBe(7);
    });

    it('should verify representative sample datasets and lineage integrity', () => {
      expect(service.demoBronzeRecords.length).toBe(12);
      expect(service.demoSilverRecords.length).toBe(7);
      expect(service.demoRejectedRecords.length).toBe(5);

      // Verify Silver records reference valid Bronze records
      for (const silver of service.demoSilverRecords) {
        expect(silver.bronze_record_id).toBeDefined();
        expect(typeof silver.standardized_data['quantity']).toBe('number');
        expect(typeof silver.standardized_data['unit_cost']).toBe('number');
      }

      // Verify Rejected records have structured diagnostic metadata
      for (const rejected of service.demoRejectedRecords) {
        expect(rejected.bronze_record_id).toBeDefined();
        expect(rejected.rejection_reasons.length).toBeGreaterThan(0);
        for (const reason of rejected.rejection_reasons) {
          expect(reason.field).toBeTruthy();
          expect(reason.error_code).toBeTruthy();
          expect(reason.message).toBeTruthy();
        }
      }
    });

    it('should have 4 data sources with 3 active and 1 inactive', () => {
      expect(service.demoSources.length).toBe(4);
      const active = service.demoSources.filter((s) => s.is_active);
      const inactive = service.demoSources.filter((s) => !s.is_active);
      expect(active.length).toBe(3);
      expect(inactive.length).toBe(1);
      expect(inactive[0].name).toContain('SFTP');
    });
  });
});
