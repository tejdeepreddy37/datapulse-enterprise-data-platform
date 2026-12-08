import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { PipelineMonitorComponent } from './pipeline-monitor.component';
import { ModeService } from '../../core/services/mode.service';
import { SourceService } from '../../core/services/source.service';
import { BatchService } from '../../core/services/batch.service';
import { QualityService } from '../../core/services/quality.service';
import { DataSource } from '../../core/models/source.model';
import { BatchRead, BatchDetailRead } from '../../core/models/batch.model';
import { SilverRecordRead, RejectedRecordRead } from '../../core/models/quality.model';

describe('PipelineMonitorComponent — Integration & Cross-View Reconciliation Audit', () => {
  let component: PipelineMonitorComponent;
  let fixture: ComponentFixture<PipelineMonitorComponent>;
  let modeService: ModeService;
  let sourceService: SourceService;
  let batchService: BatchService;
  let qualityService: QualityService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [PipelineMonitorComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ModeService,
        SourceService,
        BatchService,
        QualityService,
      ],
    }).compileComponents();

    modeService = TestBed.inject(ModeService);
    sourceService = TestBed.inject(SourceService);
    batchService = TestBed.inject(BatchService);
    qualityService = TestBed.inject(QualityService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('Demo Mode Invariants & Reconciliation', () => {
    beforeEach(() => {
      modeService.setMode('demo');
      fixture = TestBed.createComponent(PipelineMonitorComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should initialize with deterministic demo metrics identical to Dashboard', () => {
      expect(component).toBeTruthy();
      expect(component.modeService.isDemo()).toBe(true);

      // Matches Dashboard Demo metrics exactly
      expect(component.activeSourcesCount).toBe(3);
      expect(component.totalRecordsReceived).toBe(2890);
      expect(component.totalRecordsStored).toBe(2850);
      expect(component.totalRecordsExamined).toBe(2050);
      expect(component.totalSilverRecords).toBe(1980);
      expect(component.totalQuarantinedRecords).toBe(70);
      expect(component.overallConformanceRate).toBe(96.6);

      // Cross-view Reconciliation Invariant: E = V + R
      expect(component.totalRecordsExamined).toBe(
        component.totalSilverRecords + component.totalQuarantinedRecords
      );
    });

    it('should generate accurate stage metadata in Demo Mode', () => {
      const meta = component.stageMetadata;
      expect(meta['sources'].metricValue).toContain('3 Operational');
      expect(meta['sources'].sublabel).toContain('SAP ERP');
      expect(meta['bronze'].metricValue).toContain('2,850 records');
      expect(meta['quality'].metricValue).toContain('96.6%');
      expect(meta['silver'].metricValue).toContain('1,980 records');
      expect(meta['rejected'].metricValue).toContain('70 records');
    });
  });

  describe('Live Mode (Empty Database State)', () => {
    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(sourceService, 'getSources').mockReturnValue(of([]));
      vi.spyOn(batchService, 'getBatches').mockReturnValue(of([]));

      fixture = TestBed.createComponent(PipelineMonitorComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should display honest zero states and no demo data in Live Mode', () => {
      expect(component.modeService.isDemo()).toBe(false);
      expect(component.activeSourcesCount).toBe(0);
      expect(component.totalRecordsReceived).toBe(0);
      expect(component.totalRecordsStored).toBe(0);
      expect(component.totalRecordsExamined).toBe(0);
      expect(component.totalSilverRecords).toBe(0);
      expect(component.totalQuarantinedRecords).toBe(0);
      expect(component.overallConformanceRate).toBe(0);

      // Verify metadata does not output hardcoded demo names in Live Mode
      const meta = component.stageMetadata;
      expect(meta['sources'].sublabel).toBe('No active connectors');
      expect(meta['sources'].inputCount).toBe('0 Configured');
    });
  });

  describe('Live Mode (API Offline)', () => {
    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(sourceService, 'getSources').mockReturnValue(
        throwError(() => new Error('API Offline'))
      );
      vi.spyOn(batchService, 'getBatches').mockReturnValue(
        throwError(() => new Error('API Offline'))
      );

      fixture = TestBed.createComponent(PipelineMonitorComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should keep all metrics at zero when backend API is offline', () => {
      expect(component.activeSourcesCount).toBe(0);
      expect(component.totalRecordsReceived).toBe(0);
      expect(component.totalRecordsStored).toBe(0);
      expect(component.totalRecordsExamined).toBe(0);
      expect(component.totalSilverRecords).toBe(0);
      expect(component.totalQuarantinedRecords).toBe(0);
    });
  });

  describe('Live Mode with Successful API Data', () => {
    const mockSources: DataSource[] = [
      { id: 1, name: 'Prod Kafka Source', source_type: 'rest', is_active: true, created_at: '2026-11-15T00:00:00Z', validation_config: null },
    ];
    const mockBatches: BatchDetailRead[] = [
      {
        batch_id: 'batch-live-99',
        source_id: 1,
        status: 'succeeded',
        records_received: 200,
        records_stored: 200,
        bytes_received: 4096,
        started_at: '2026-11-15T01:00:00Z',
        completed_at: '2026-11-15T01:02:00Z',
        created_at: '2026-11-15T01:00:00Z',
        error_message: null,
        metadata: {},
      },
    ];
    const mockSilver: SilverRecordRead[] = Array(180).fill(null).map((_, i) => ({
      id: i + 1,
      batch_id: 'batch-live-99',
      bronze_record_id: i + 1,
      record_index: i,
      standardized_data: { val: i },
      created_at: '2026-11-15T01:02:00Z',
    }));
    const mockRejected: RejectedRecordRead[] = Array(20).fill(null).map((_, i) => ({
      id: i + 1,
      batch_id: 'batch-live-99',
      bronze_record_id: i + 181,
      record_index: i + 180,
      rejection_reasons: [{ field: 'val', error_code: 'min_value', message: 'Fail', original_value: -1 }],
      rejected_at: '2026-11-15T01:02:00Z',
    }));

    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(sourceService, 'getSources').mockReturnValue(of(mockSources));
      vi.spyOn(batchService, 'getBatches').mockReturnValue(of(mockBatches));
      vi.spyOn(qualityService, 'getSilverRecords').mockReturnValue(of(mockSilver));
      vi.spyOn(qualityService, 'getRejectedRecords').mockReturnValue(of(mockRejected));

      fixture = TestBed.createComponent(PipelineMonitorComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should compute live reconciliation correctly (200 = 180 + 20, 90.0% yield)', () => {
      expect(component.activeSourcesCount).toBe(1);
      expect(component.totalRecordsReceived).toBe(200);
      expect(component.totalRecordsStored).toBe(200);
      expect(component.totalRecordsExamined).toBe(200);
      expect(component.totalSilverRecords).toBe(180);
      expect(component.totalQuarantinedRecords).toBe(20);
      expect(component.overallConformanceRate).toBe(90.0);
    });
  });

  describe('Mode Switching without Stale State', () => {
    it('should refresh metrics dynamically upon mode toggle', () => {
      modeService.setMode('demo');
      fixture = TestBed.createComponent(PipelineMonitorComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(component.totalRecordsReceived).toBe(2890);
      expect(component.activeSourcesCount).toBe(3);

      vi.spyOn(sourceService, 'getSources').mockReturnValue(of([]));
      vi.spyOn(batchService, 'getBatches').mockReturnValue(of([]));

      // Toggle to Live
      modeService.setMode('live');
      fixture.detectChanges();

      expect(component.totalRecordsReceived).toBe(0);
      expect(component.activeSourcesCount).toBe(0);

      // Toggle back to Demo
      modeService.setMode('demo');
      fixture.detectChanges();

      expect(component.totalRecordsReceived).toBe(2890);
      expect(component.activeSourcesCount).toBe(3);
    });
  });
});
