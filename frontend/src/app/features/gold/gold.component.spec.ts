import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { GoldComponent } from './gold.component';
import { ModeService } from '../../core/services/mode.service';
import { GoldService } from '../../core/services/gold.service';
import { ToastService } from '../../core/services/toast.service';

describe('GoldComponent — M7 Curated Intelligence & Incremental Engine', () => {
  let component: GoldComponent;
  let fixture: ComponentFixture<GoldComponent>;
  let modeService: ModeService;
  let goldService: GoldService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [GoldComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ModeService,
        GoldService,
        ToastService,
      ],
    }).compileComponents();

    modeService = TestBed.inject(ModeService);
    goldService = TestBed.inject(GoldService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('Demo Mode Invariants', () => {
    beforeEach(() => {
      modeService.setMode('demo');
      fixture = TestBed.createComponent(GoldComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should create component and load demo data', () => {
      expect(component).toBeTruthy();
      expect(component.inventoryItems.length).toBeGreaterThan(0);
      expect(component.supplierPerformance.length).toBeGreaterThan(0);
      expect(component.distinctSKUsCount).toBeGreaterThan(0);
    });

    it('should switch tabs between analytics and incremental', () => {
      expect(component.activeTab).toBe('analytics');
      component.activeTab = 'processing';
      expect(component.activeTab).toBe('processing');
      component.activeTab = 'analytics';
      expect(component.activeTab).toBe('analytics');
    });

    it('should open and close inspect run modal', () => {
      expect(component.selectedRunForModal).toBeNull();
      const mockRun = modeService.demoGoldRuns[0];
      component.openRunModal(mockRun);
      expect(component.selectedRunForModal).toEqual(mockRun);
      component.closeRunModal();
      expect(component.selectedRunForModal).toBeNull();
    });
  });

  describe('Live Mode Integration', () => {
    beforeEach(() => {
      modeService.setMode('live');
      vi.spyOn(goldService, 'getInventory').mockReturnValue(
        of({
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
              batch_id: 1,
              last_updated_at: '2026-11-15T12:00:00Z',
            },
          ],
          total: 1,
          skip: 0,
          limit: 50,
        })
      );
      vi.spyOn(goldService, 'getSupplierPerformance').mockReturnValue(
        of({ items: [], total: 0 })
      );
      vi.spyOn(goldService, 'getSalesAnalytics').mockReturnValue(
        of({ items: [], total: 0, skip: 0, limit: 50 })
      );
      vi.spyOn(goldService, 'getWatermarks').mockReturnValue(
        of([])
      );
      vi.spyOn(goldService, 'getRuns').mockReturnValue(
        of({ runs: [], total: 0, skip: 0, limit: 20 })
      );

      fixture = TestBed.createComponent(GoldComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should display live inventory item from service', () => {
      expect(component.inventoryItems.length).toBe(1);
      expect(component.inventoryItems[0].sku).toBe('SKU-A100');
      expect(component.distinctSKUsCount).toBe(1);
      expect(component.totalInventoryValue).toBe(2940.0);
    });
  });
});
