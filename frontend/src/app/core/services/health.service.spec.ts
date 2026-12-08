import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HealthService } from './health.service';
import { ModeService } from './mode.service';
import { HealthResponse, DatabaseHealthResponse } from '../models/health.model';

describe('HealthService', () => {
  let service: HealthService;
  let modeService: ModeService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        HealthService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(HealthService);
    modeService = TestBed.inject(ModeService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should return demo health and db health in demo mode without HTTP requests', () => {
    modeService.setMode('demo');

    service.getHealth().subscribe((res: HealthResponse) => {
      expect(res.status).toBe('healthy');
      expect(res.app_name).toBe('DataPulse Engine (Demo)');
      expect(res.environment).toBe('development');
      expect(res.version).toBe('0.1.0');
      expect(res.timestamp).toBe('2026-11-15T10:00:00Z');
    });

    service.getDatabaseHealth().subscribe((res: DatabaseHealthResponse) => {
      expect(res.status).toBe('healthy');
      expect(res.database).toBe('connected');
      expect(res.timestamp).toBe('2026-11-15T10:00:00Z');
    });

    httpTesting.expectNone('/health');
    httpTesting.expectNone('/api/v1/health/database');
  });

  it('should query live endpoints when in live mode', () => {
    modeService.setMode('live');

    const mockHealth: HealthResponse = {
      status: 'healthy',
      app_name: 'DataPulse Core',
      environment: 'production',
      version: '1.0.0',
      timestamp: '2026-11-15T12:00:00Z',
    };

    service.getHealth().subscribe((res) => {
      expect(res.status).toBe('healthy');
      expect(res.environment).toBe('production');
    });

    const req1 = httpTesting.expectOne('/health');
    expect(req1.request.method).toBe('GET');
    req1.flush(mockHealth);

    const mockDbHealth: DatabaseHealthResponse = {
      status: 'healthy',
      database: 'connected',
      timestamp: '2026-11-15T12:00:00Z',
    };

    service.getDatabaseHealth().subscribe((res) => {
      expect(res.database).toBe('connected');
    });

    const req2 = httpTesting.expectOne('/api/v1/health/database');
    expect(req2.request.method).toBe('GET');
    req2.flush(mockDbHealth);
  });
});
